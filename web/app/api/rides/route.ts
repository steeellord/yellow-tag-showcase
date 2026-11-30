import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { getSystemSetting, SYSTEM_KEYS } from '@/lib/system';
import { parseRideInput } from '@/lib/ride-validation';
import { withLegacyFallback } from '@/lib/ride-legacy';
import { attachRidePricing, getPriceForViewer } from '@/lib/cost';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const now = new Date();
        const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

        // Only OPEN rides departing in the future (plus rides that left
        // within the last hour, so a just-departed ride does not vanish).
        const rides = await prisma.rideOffer.findMany({
            where: {
                status: 'OPEN',
                departureTime: { gte: oneHourAgo },
            },
            include: {
                host: { select: { id: true, name: true, trustScore: true, gender: true, avatarSeed: true } },
            },
            orderBy: { departureTime: 'asc' },
        });

        // Each ride carries its computed pricing (total, member count, and
        // both per-person prices) so clients display the server's split
        // instead of recomputing it themselves.
        const fixed = await withLegacyFallback(rides);
        // The public list never carries contact details: the host's phone,
        // driver name and number plate are only served by the ride detail
        // endpoint, and only to the host and approved riders.
        const publicRides = fixed.map((ride) => attachRidePricing({ ...ride, contactNumber: null, vehicleNumber: null, driverName: null }));
        return NextResponse.json({ rides: publicRides });
    } catch (error) {
        console.error('Error fetching rides:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const isPaused = await getSystemSetting(SYSTEM_KEYS.PAUSE_NEW_RIDES);
        if (isPaused) {
            return NextResponse.json({ error: 'New ride creation is temporarily paused by admin.' }, { status: 503 });
        }

        const body = await request.json();
        const parsed = parseRideInput(body);
        if (!parsed.ok) {
            return NextResponse.json({ error: parsed.error }, { status: 400 });
        }
        const ride = parsed.value;

        // Anti-spam: cap how fast one account can post, and how many open
        // rides it can hold at once. Admins are exempt (test-ride seeding).
        const poster = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
        if (poster?.role !== 'ADMIN') {
          const [postedLastHour, openRides] = await Promise.all([
            prisma.rideOffer.count({ where: { hostId: userId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } } }),
            prisma.rideOffer.count({ where: { hostId: userId, status: 'OPEN', departureTime: { gt: new Date() } } }),
          ]);
          if (postedLastHour >= 10) {
            return NextResponse.json({ error: "You've posted a lot of rides in the last hour. Try again a bit later." }, { status: 429 });
          }
          if (openRides >= 25) {
            return NextResponse.json({ error: 'You already have 25 open rides. Cancel some before posting more.' }, { status: 429 });
          }
        }

        // The stored per-person price is the viewer price at creation time
        // (host only, so total / 2). parseRideInput still recomputes the old
        // total / seats split, which is overridden here: under dynamic split
        // pricing the price a viewer pays depends on the live member count,
        // so no fixed per-person figure is ever written as the price.
        const storedPrice = getPriceForViewer({ seats: ride.seats, seatsTaken: 0, totalTripCost: ride.totalTripCost });

        const created = await prisma.rideOffer.create({
            data: {
                hostId: userId,
                origin: ride.origin,
                destination: ride.destination,
                departureTime: ride.departureTime,
                seats: ride.seats,
                price: storedPrice,
                totalTripCost: ride.totalTripCost,
                vehicleType: ride.vehicleType,
                vehicleModel: ride.vehicleModel,
                vehicleNumber: ride.vehicleNumber,
                ac: ride.ac,
                driverName: ride.driverName,
                contactNumber: ride.contactNumber,
                genderPref: ride.genderPref,
                notes: ride.notes,
                originLat: ride.originLat,
                originLng: ride.originLng,
                destLat: ride.destLat,
                destLng: ride.destLng,
                status: 'OPEN',
                seatsTaken: 0,
            },
        });

        return NextResponse.json({ success: true, ride: attachRidePricing(created) }, { status: 201 });
    } catch (error) {
        console.error('[API] Create Ride Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
