import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// APNs device tokens are hex strings (64 chars today; allow growth).
const isToken = (t: unknown): t is string => typeof t === 'string' && /^[0-9a-fA-F]{32,200}$/.test(t);

// POST /api/devices { token } — register this phone for push notifications.
export async function POST(request: Request) {
  try {
    const userId = await getDbUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    if (!isToken(body.token)) return NextResponse.json({ error: 'Invalid token' }, { status: 400 });
    const token = body.token.toLowerCase();
    await prisma.$executeRaw`
      INSERT INTO "DeviceToken" ("userId", "token", "platform", "updatedAt")
      VALUES (${userId}, ${token}, 'ios', now())
      ON CONFLICT ("token") DO UPDATE SET "userId" = EXCLUDED."userId", "updatedAt" = now()`;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[API] Register Device Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// DELETE /api/devices { token } — stop pushes to this phone (sign-out).
export async function DELETE(request: Request) {
  try {
    const userId = await getDbUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    if (!isToken(body.token)) return NextResponse.json({ error: 'Invalid token' }, { status: 400 });
    await prisma.$executeRaw`DELETE FROM "DeviceToken" WHERE "token" = ${body.token.toLowerCase()} AND "userId" = ${userId}`;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[API] Unregister Device Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
