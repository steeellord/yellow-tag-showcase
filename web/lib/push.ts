import http2 from 'node:http2';
import crypto from 'node:crypto';
import prisma from '@/lib/prisma';

// Apple Push Notifications (APNs) for the iOS app.
//
// Switched on by four Vercel environment variables (from an Apple
// Developer Program account → Certificates, IDs & Profiles → Keys):
//   APNS_KEY_ID    the key's 10-character id
//   APNS_TEAM_ID   your Apple team id
//   APNS_KEY       the contents of the .p8 file (newlines may be written as \n)
//   APNS_ENV       'production' (TestFlight/App Store) or 'sandbox' (Xcode builds)
// Optional: APNS_BUNDLE_ID (defaults to the app's bundle id).
// Until they are set, sendPush quietly does nothing.

let cachedJwt: { token: string; at: number } | null = null;

function providerToken(): string | null {
  const keyId = process.env.APNS_KEY_ID;
  const teamId = process.env.APNS_TEAM_ID;
  const key = process.env.APNS_KEY;
  if (!keyId || !teamId || !key) return null;
  if (cachedJwt && Date.now() - cachedJwt.at < 50 * 60 * 1000) return cachedJwt.token;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = b64({ alg: 'ES256', kid: keyId }) + '.' + b64({ iss: teamId, iat: Math.floor(Date.now() / 1000) });
  const signature = crypto
    .sign('sha256', Buffer.from(unsigned), { key: key.replace(/\\n/g, '\n'), dsaEncoding: 'ieee-p1363' })
    .toString('base64url');
  cachedJwt = { token: unsigned + '.' + signature, at: Date.now() };
  return cachedJwt.token;
}

export type PushMessage = {
  title: string;
  body: string;
  /** App tab to open when tapped: explore | trips | inbox */
  tab?: string;
  /** Groups related notifications together on the lock screen. */
  threadId?: string;
};

export async function sendPush(userIds: string[], message: PushMessage): Promise<void> {
  try {
    const jwt = providerToken();
    const ids = [...new Set(userIds.filter(Boolean))];
    if (!jwt || ids.length === 0) return;

    const rows = await prisma.$queryRaw<{ token: string }[]>`SELECT "token" FROM "DeviceToken" WHERE "userId" = ANY(${ids})`;
    if (rows.length === 0) return;

    const host = process.env.APNS_ENV === 'sandbox' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
    const topic = process.env.APNS_BUNDLE_ID || 'com.abhishek.drovanova';
    const payload = JSON.stringify({
      aps: {
        alert: { title: message.title.slice(0, 80), body: message.body.slice(0, 240) },
        sound: 'default',
        'thread-id': message.threadId ?? message.tab ?? 'general',
      },
      tab: message.tab ?? 'explore',
    });

    const client = http2.connect(host);
    client.on('error', () => {});
    const dead: string[] = [];
    await Promise.all(
      rows.map(
        ({ token }) =>
          new Promise<void>((resolve) => {
            const req = client.request({
              ':method': 'POST',
              ':path': '/3/device/' + token,
              authorization: 'bearer ' + jwt,
              'apns-topic': topic,
              'apns-push-type': 'alert',
              'apns-priority': '10',
              'content-type': 'application/json',
            });
            req.setTimeout(8000, () => { req.close(); resolve(); });
            req.on('response', (headers) => {
              if (Number(headers[':status']) === 410) dead.push(token); // token no longer valid
            });
            req.on('data', () => {});
            req.on('end', () => resolve());
            req.on('error', () => resolve());
            req.end(payload);
          }),
      ),
    );
    client.close();
    if (dead.length > 0) {
      await prisma.$executeRaw`DELETE FROM "DeviceToken" WHERE "token" = ANY(${dead})`;
    }
  } catch (error) {
    console.error('[push] send failed', error);
  }
}
