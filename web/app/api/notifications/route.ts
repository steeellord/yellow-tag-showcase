import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// GET /api/notifications — the signed-in user's unread notifications
// from the last 7 days (e.g. a rider reminding them about a request).
// Returned once, then marked read, so each one is delivered a single time.
export async function GET() {
  try {
    const userId = await getDbUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const notifications = await prisma.notification.findMany({
      where: {
        userId,
        read: false,
        createdAt: { gt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
      orderBy: { createdAt: 'asc' },
      take: 20,
      select: { id: true, type: true, message: true, createdAt: true },
    });

    if (notifications.length > 0) {
      await prisma.notification.updateMany({
        where: { id: { in: notifications.map((n) => n.id) }, userId },
        data: { read: true },
      });
    }

    return NextResponse.json({
      notifications: notifications.map((n) => ({
        id: n.id,
        type: n.type.split(':')[0],
        message: n.message,
        createdAt: n.createdAt,
      })),
    });
  } catch (error) {
    console.error('[API] Notifications Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
