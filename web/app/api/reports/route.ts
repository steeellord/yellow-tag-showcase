import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// Reasons a rider can report someone they travelled (or chatted) with.
const REASONS = [
  'FAKE_GENDER',
  'FAKE_PROFILE',
  'UNSAFE_BEHAVIOUR',
  'HARASSMENT',
  'NO_SHOW',
  'PAYMENT_ISSUE',
  'SPAM',
  'OTHER',
] as const;

// POST /api/reports — a signed-in user reports another user, optionally
// about a specific ride. Bounded input, one report per person per day,
// and at most 10 reports a day per reporter, so it cannot be abused.
export async function POST(request: Request) {
  try {
    const userId = await getDbUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const reportedUserId = typeof body.reportedUserId === 'string' ? body.reportedUserId.slice(0, 64) : '';
    const reason = typeof body.reason === 'string' ? body.reason : '';
    const details = typeof body.details === 'string' ? body.details.trim().slice(0, 1000) : '';
    const rideId = typeof body.rideId === 'string' ? body.rideId.slice(0, 64) : '';

    if (!reportedUserId || reportedUserId === userId) {
      return NextResponse.json({ error: 'Choose someone to report' }, { status: 400 });
    }
    if (!(REASONS as readonly string[]).includes(reason)) {
      return NextResponse.json({ error: 'Choose a reason' }, { status: 400 });
    }

    const target = await prisma.user.findUnique({ where: { id: reportedUserId }, select: { id: true } });
    if (!target) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [reportsToday, duplicate] = await Promise.all([
      prisma.report.count({ where: { reporterId: userId, createdAt: { gt: since } } }),
      prisma.report.findFirst({ where: { reporterId: userId, reportedUserId, createdAt: { gt: since } } }),
    ]);
    if (duplicate) {
      return NextResponse.json({ success: true, duplicate: true });
    }
    if (reportsToday >= 10) {
      return NextResponse.json({ error: 'You have sent a lot of reports today. Try again tomorrow.' }, { status: 429 });
    }

    const summary = [reason, rideId ? 'ride:' + rideId : null, details || null]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 1500);

    await prisma.report.create({
      data: { reporterId: userId, reportedUserId, reason: summary },
    });

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error('[API] Create Report Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
