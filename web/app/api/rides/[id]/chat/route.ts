import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { syncRideChat } from '@/lib/ride-chat';

export const dynamic = 'force-dynamic';

// POST /api/rides/[id]/chat — open the ride's group chat. Only the host
// and approved riders can; everyone else is refused. Creating/syncing is
// idempotent, so the app can call this every time the chat is opened.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = await getDbUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ride = await prisma.rideOffer.findUnique({
      where: { id },
      select: {
        hostId: true,
        departureTime: true,
        status: true,
        requests: { where: { requesterId: userId, status: 'APPROVED' }, select: { id: true } },
      },
    });
    if (!ride) {
      return NextResponse.json({ error: 'Ride not found' }, { status: 404 });
    }
    const isMember = ride.hostId === userId || ride.requests.length > 0;
    if (!isMember) {
      return NextResponse.json({ error: 'Only the host and approved riders can open this chat' }, { status: 403 });
    }
    if (ride.status === 'CANCELLED' || ride.departureTime.getTime() < Date.now() - 24 * 60 * 60 * 1000) {
      return NextResponse.json({ error: 'This ride chat has closed' }, { status: 410 });
    }

    const conversationId = await syncRideChat(id);
    return NextResponse.json({ conversationId });
  } catch (error) {
    console.error('[API] Ride Chat Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
