import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { sendPush } from '@/lib/push';

export const dynamic = 'force-dynamic';

const COOLDOWN_MS = 30 * 60 * 1000; // one reminder every 30 minutes
const MAX_PINGS = 3; // per request, ever

// POST /api/rides/[id]/ping — a rider whose request is still pending
// nudges the host. Stored as a Notification for the host; the app picks
// it up and shows a banner / push. Spam-proof: only the requester, only
// while PENDING, once per 30 minutes and at most 3 times per request.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = await getDbUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rideRequest = await prisma.rideRequest.findFirst({
      where: { rideId: id, requesterId: userId },
      include: { ride: { select: { hostId: true, origin: true, destination: true, status: true, departureTime: true } } },
    });
    if (!rideRequest) {
      return NextResponse.json({ error: 'You have not requested this ride' }, { status: 404 });
    }
    if (rideRequest.status !== 'PENDING') {
      return NextResponse.json({ error: 'Your request has already been answered' }, { status: 400 });
    }
    if (rideRequest.ride.status !== 'OPEN' || rideRequest.ride.departureTime.getTime() <= Date.now()) {
      return NextResponse.json({ error: 'This ride is no longer open' }, { status: 400 });
    }

    const type = 'RIDE_PING:' + rideRequest.id;
    const pings = await prisma.notification.findMany({
      where: { userId: rideRequest.ride.hostId, type },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
      take: MAX_PINGS,
    });
    if (pings.length >= MAX_PINGS) {
      return NextResponse.json({ error: 'The host has been reminded the maximum number of times' }, { status: 429 });
    }
    if (pings[0] && Date.now() - pings[0].createdAt.getTime() < COOLDOWN_MS) {
      const minutes = Math.ceil((COOLDOWN_MS - (Date.now() - pings[0].createdAt.getTime())) / 60000);
      return NextResponse.json({ error: 'You can remind the host again in ' + minutes + ' min' }, { status: 429 });
    }

    const me = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    await prisma.notification.create({
      data: {
        userId: rideRequest.ride.hostId,
        type,
        message: (me?.name || 'A rider') + ' is waiting for you to approve their seat on '
          + rideRequest.ride.origin + ' → ' + rideRequest.ride.destination,
      },
    });

    await sendPush([rideRequest.ride.hostId], { title: (me?.name || 'A rider') + ' is waiting for you', body: 'Approve their seat on ' + rideRequest.ride.origin.split(',')[0] + ' \u2192 ' + rideRequest.ride.destination.split(',')[0], tab: 'trips' });
    return NextResponse.json({ success: true, remaining: MAX_PINGS - pings.length - 1 });
  } catch (error) {
    console.error('[API] Ride Ping Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
