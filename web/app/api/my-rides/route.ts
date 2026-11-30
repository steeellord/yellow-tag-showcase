import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { withLegacyFallback } from '@/lib/ride-legacy';
import { attachRidePricing } from '@/lib/cost';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const userId = await getDbUserId();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        // Rides hosted by the user
        const hostedRidesRaw = await prisma.rideOffer.findMany({
            where: { hostId: userId },
            include: {
                host: { select: { id: true, name: true, trustScore: true, avatarSeed: true, gender: true } },
                // The host needs every request on their ride to approve or decline it.
                requests: {
                  orderBy: { createdAt: 'asc' },
                  include: {
                    requester: {
                      select: { id: true, name: true, trustScore: true, avatarSeed: true, gender: true, dept: true, year: true, isStudent: true },
                    },
                  },
                },
            },
            orderBy: { departureTime: 'desc' },
        });

        // Rides requested/joined by the user
        const myRequestsRaw = await prisma.rideRequest.findMany({
            where: { requesterId: userId },
            include: {
                ride: {
                    include: {
                        host: {
                            select: {
                                id: true,
                                name: true,
                                trustScore: true,
                                dept: true,
                                year: true,
                                avatarSeed: true,
                            },
                        },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
        });

        // Legacy rows (pre-restore) keep their values in totalSeats /
        // filledSeats / totalCost; repair them on read so hosted and joined
        // rides show real prices and seat counts instead of
        // "Price not set"/"FULL". Each ride also carries its computed
        // pricing (total, member count, per-person prices) so the cards
        // show the server's split.
        const [hostedRides, joinedRides] = await Promise.all([
            withLegacyFallback(hostedRidesRaw).then((rides) => rides.map(attachRidePricing)),
            (async () => {
                const rides = myRequestsRaw.map((r) => r.ride);
                const fixed = await withLegacyFallback(rides);
                const byId = new Map(fixed.map((r) => [r.id, attachRidePricing(r)]));
                // Contact details only once the host has approved you.
                return myRequestsRaw.map((r) => {
                    const ride = byId.get(r.ride.id) ?? attachRidePricing(r.ride);
                    return {
                        ...r,
                        ride: r.status === 'APPROVED' ? ride : { ...ride, contactNumber: null, vehicleNumber: null, driverName: null },
                    };
                });
            })(),
        ]);

        return NextResponse.json({ hostedRides, myRequests: joinedRides });
    } catch (error) {
        console.error('[API] My Rides Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
