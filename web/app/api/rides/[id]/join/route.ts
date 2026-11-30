import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { sendPush } from '@/lib/push';
import { fetchLegacyRideColumns, getEffectiveRideCapacity } from '@/lib/ride-legacy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;

        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json().catch(() => ({}));
        const requestedSeats = body.seats === undefined ? 1 : Number(body.seats);
        if (!Number.isInteger(requestedSeats) || requestedSeats < 1 || requestedSeats > 6) {
            return NextResponse.json({ error: 'Seats must be between 1 and 6' }, { status: 400 });
        }

        // Anti-spam: at most 20 join requests per user per hour.
        const joinsLastHour = await prisma.rideRequest.count({
          where: { requesterId: userId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } },
        });
        if (joinsLastHour >= 20) {
          return NextResponse.json({ error: "You've sent a lot of requests in the last hour. Try again later." }, { status: 429 });
        }
        const ride = await prisma.rideOffer.findUnique({ where: { id } });
        if (!ride) return NextResponse.json({ error: 'Ride not found' }, { status: 404 });

        if (ride.hostId === userId) {
            return NextResponse.json({ error: 'Cannot join your own ride' }, { status: 400 });
        }
        if (ride.status !== 'OPEN') {
            return NextResponse.json({ error: 'This ride is no longer open' }, { status: 400 });
        }
        if (ride.departureTime.getTime() <= Date.now()) {
            return NextResponse.json({ error: 'This ride has already departed' }, { status: 400 });
        }

        // Gender preference check
        if (ride.genderPref === 'SAME_GENDER') {
            const [host, user] = await Promise.all([
                prisma.user.findUnique({ where: { id: ride.hostId }, select: { gender: true } }),
                prisma.user.findUnique({ where: { id: userId }, select: { gender: true, name: true } }),
            ]);
            if (host?.gender && user?.gender && host.gender !== user.gender) {
                return NextResponse.json({
                    error: `This ride is for ${host.gender.toLowerCase()}s only`,
                }, { status: 403 });
            }
        }

        const existingRequest = await prisma.rideRequest.findFirst({
            where: { rideId: id, requesterId: userId },
        });
        if (existingRequest) {
            return NextResponse.json({ error: 'Already requested' }, { status: 400 });
        }

        // Reserve the seat(s) and create the request in one transaction.
        // The conditional update is the overbooking guard: it only succeeds
        // when enough seats are still free at the moment the row is locked,
        // so two simultaneous joins cannot both take the last seat. If the
        // request insert then fails, the whole transaction rolls back and
        // the seat is released.
        //
        // Capacity comes from the legacy-aware helper, not the raw columns:
        // a pure legacy row has seats 0 with its real capacity in
        // totalSeats, so guarding on ride.seats would report every legacy
        // ride as full. The guard is translated onto the stored seatsTaken
        // column by subtracting the legacy-held seats, which live in
        // filledSeats rather than in the column being incremented.
        const legacyById = await fetchLegacyRideColumns([id]);
        const capacity = getEffectiveRideCapacity(ride, legacyById.get(id));
        try {
            const rideRequest = await prisma.$transaction(async (tx) => {
                const reserved = await tx.rideOffer.updateMany({
                    where: {
                        id,
                        status: 'OPEN',
                        seatsTaken: { lte: capacity.seats - requestedSeats - capacity.legacyHeld },
                    },
                    data: { seatsTaken: { increment: requestedSeats } },
                });
                if (reserved.count === 0) {
                    throw new Error('RIDE_FULL');
                }
                const requester = await tx.user.findUnique({
                    where: { id: userId },
                    select: { name: true },
                });
                return tx.rideRequest.create({
                    data: {
                        rideId: id,
                        requesterId: userId,
                        status: 'PENDING',
                        seats: requestedSeats,
                        userName: requester?.name ?? null,
                    },
                });
            });
            await sendPush([ride.hostId], {
                title: (rideRequest.userName || 'Someone') + ' wants to join',
                body: ride.origin.split(',')[0] + ' \u2192 ' + ride.destination.split(',')[0] + ' \u00b7 ' + requestedSeats + (requestedSeats === 1 ? ' seat' : ' seats') + '. Tap to approve.',
                tab: 'trips',
            });
            return NextResponse.json({ success: true, request: rideRequest }, { status: 201 });
        } catch (e) {
            if (e instanceof Error && e.message === 'RIDE_FULL') {
                return NextResponse.json({ error: 'Ride is full' }, { status: 400 });
            }
            throw e;
        }
    } catch (error) {
        console.error('[API] Join Ride Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
