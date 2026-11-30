import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { parseRideInput } from '@/lib/ride-validation';
import { withLegacyFallback } from '@/lib/ride-legacy';
import { attachRidePricing, getPriceForViewer } from '@/lib/cost';
import { postRideNotice, memberFare } from '@/lib/ride-chat';
import { sendPush } from '@/lib/push';

// Everyone holding a seat on a ride (pending or approved).
async function riderIds(rideId: string): Promise<string[]> {
    const reqs = await prisma.rideRequest.findMany({ where: { rideId, status: { in: ['PENDING', 'APPROVED'] } }, select: { requesterId: true } });
    return reqs.map((r) => r.requesterId);
}

const shortRoute = (r: { origin: string; destination: string }) => r.origin.split(',')[0] + ' \u2192 ' + r.destination.split(',')[0];

export const dynamic = 'force-dynamic';

const HOST_SELECT = {
    id: true, name: true, trustScore: true, dept: true, year: true,
    gender: true, uniqueId: true, role: true, isStudent: true,
    registrationNumber: true, avatarSeed: true,
};

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;

        // The ride and its requests are fetched separately on purpose.
        // The requests table has drifted from the schema before (a column
        // the schema declared did not exist live), and a single query that
        // joins the two tables turns that drift into a 500 for a ride that
        // exists. The ride itself is always served when it exists; a
        // requests failure only degrades the passenger list.
        const ride = await prisma.rideOffer.findUnique({
            where: { id },
            include: {
                host: { select: HOST_SELECT },
            },
        });

        if (!ride) {
            return NextResponse.json({ error: 'Ride not found' }, { status: 404 });
        }

        let requests: {
            id: string;
            status: string;
            seats: number;
            otp: string | null;
            isBoarded: boolean;
            requester: {
                id: string;
                name: string | null;
                uniqueId: string | null;
                role: string;
                isStudent: boolean;
                registrationNumber: string | null;
                dept: string | null;
                year: string | null;
                avatarSeed: string | null;
            };
        }[] = [];
        let requestsUnavailable = false;
        try {
            requests = await prisma.rideRequest.findMany({
                where: { rideId: id },
                include: {
                    requester: {
                        select: { id: true, name: true, uniqueId: true, role: true, isStudent: true, registrationNumber: true, dept: true, year: true, avatarSeed: true },
                    },
                },
            });
        } catch (requestsError) {
            console.error('[API] Ride Details Requests Error:', requestsError);
            requestsUnavailable = true;
        }

        const rideWithRequests = { ...ride, requests };

        // Legacy rows (pre-restore) keep their values in totalSeats /
        // filledSeats / totalCost; repair on read so the detail page shows
        // the real price and seat counts instead of "Price not set"/"FULL".
        const [fixedRide] = await withLegacyFallback([rideWithRequests]);
        const rideWithLegacy = attachRidePricing(fixedRide ?? rideWithRequests);

        // Guests get a limited preview: no passenger list, no contact
        // number, no registration details.
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({
                ride: {
                    ...rideWithLegacy,
                    host: { ...rideWithLegacy.host, uniqueId: null, registrationNumber: null },
                    requests: [],
                    contactNumber: null,
                    vehicleNumber: null,
                },
                isGuest: true,
                requestsUnavailable,
            });
        }

        // Signed-in viewers: the host sees every request with its OTP.
        // Everyone else sees only approved riders (no OTPs) plus their own
        // request with their own OTP; the host's phone number and plate go
        // only to the host and approved riders.
        const isHost = rideWithLegacy.hostId === userId;
        if (isHost) {
            return NextResponse.json({ ride: rideWithLegacy, isGuest: false, requestsUnavailable });
        }
        const isApprovedRider = rideWithLegacy.requests.some(
            (r) => r.requester?.id === userId && r.status === 'APPROVED',
        );
        const visibleRequests = rideWithLegacy.requests
            .filter((r) => r.requester?.id === userId || r.status === 'APPROVED')
            .map((r) => (r.requester?.id === userId
                ? r
                : { ...r, otp: null, requester: { ...r.requester, registrationNumber: null, uniqueId: null } }));
        return NextResponse.json({
            ride: {
                ...rideWithLegacy,
                host: { ...rideWithLegacy.host, registrationNumber: null, uniqueId: isApprovedRider ? rideWithLegacy.host.uniqueId : null },
                requests: visibleRequests,
                contactNumber: isApprovedRider ? rideWithLegacy.contactNumber : null,
                vehicleNumber: isApprovedRider ? rideWithLegacy.vehicleNumber : null,
            },
            isGuest: false,
            requestsUnavailable,
        });
    } catch (error) {
        console.error('[API] Ride Details Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

async function updateRide(request: Request, id: string) {
    const userId = await getDbUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const ride = await prisma.rideOffer.findUnique({ where: { id } });
    if (!ride) return NextResponse.json({ error: 'Ride not found' }, { status: 404 });
    if (ride.hostId !== userId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (ride.status !== 'OPEN') {
        return NextResponse.json({ error: 'Only an open ride can be edited' }, { status: 400 });
    }

    const body = await request.json();
    // Merge with the stored ride so partial updates validate against the
    // full picture (e.g. a seats-only change still re-checks the price).
    const merged = {
        origin: ride.origin,
        destination: ride.destination,
        departureTime: ride.departureTime.toISOString(),
        seats: ride.seats,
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
        ...body,
    };
    const parsed = parseRideInput(merged);
    if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const value = parsed.value;

    if (value.seats < ride.seatsTaken) {
        return NextResponse.json(
            { error: `Seats cannot be fewer than the ${ride.seatsTaken} already taken` },
            { status: 400 }
        );
    }

    const updatedRide = await prisma.rideOffer.update({
        where: { id },
        data: {
            origin: value.origin,
            destination: value.destination,
            departureTime: value.departureTime,
            seats: value.seats,
            totalTripCost: value.totalTripCost,
            // As on create: the stored per-person price is the viewer price
            // for the current member count, not the total / seats split
            // parseRideInput recomputes. The live split is always derived
            // from the total and seatsTaken on read.
            price: getPriceForViewer({ seats: value.seats, seatsTaken: ride.seatsTaken, totalTripCost: value.totalTripCost }),
            vehicleType: value.vehicleType,
            vehicleModel: value.vehicleModel,
            vehicleNumber: value.vehicleNumber,
            ac: value.ac,
            driverName: value.driverName,
            contactNumber: value.contactNumber,
            genderPref: value.genderPref,
            notes: value.notes,
            originLat: value.originLat,
            originLng: value.originLng,
            destLat: value.destLat,
            destLng: value.destLng,
        },
    });

    // Tell everyone on the ride what changed.
    const changes: string[] = [];
    if (ride.departureTime.getTime() !== updatedRide.departureTime.getTime()) changes.push('time is now ' + updatedRide.departureTime.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }));
    if (ride.seats !== updatedRide.seats) changes.push(updatedRide.seats + ' seats');
    if ((ride.totalTripCost ?? 0) !== (updatedRide.totalTripCost ?? 0)) { const fare = await memberFare(id); changes.push(fare ? 'fare is now ' + fare + ' each' : 'price updated'); }
    if (ride.origin !== updatedRide.origin || ride.destination !== updatedRide.destination) changes.push('route is now ' + shortRoute(updatedRide));
    if ((ride.notes ?? '') !== (updatedRide.notes ?? '')) changes.push('new note: ' + (updatedRide.notes ?? '').slice(0, 120));
    if (changes.length > 0) {
        await postRideNotice(id, userId, 'Host updated the ride \u00b7 ' + changes.join(' \u00b7 ')).catch(() => null);
        await sendPush(await riderIds(id), { title: 'Ride updated', body: shortRoute(updatedRide) + ': ' + changes.join(', '), tab: 'trips' });
    }
    return NextResponse.json({ ride: attachRidePricing(updatedRide) });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return updateRide(request, id);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return updateRide(request, id);
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        const userId = await getDbUserId();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const ride = await prisma.rideOffer.findUnique({ where: { id } });
        if (!ride) return NextResponse.json({ error: 'Ride not found' }, { status: 404 });

        if (ride.hostId !== userId) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        await prisma.rideOffer.update({
            where: { id },
            data: { status: 'CANCELLED' },
        });
        await postRideNotice(id, userId, 'Host cancelled this ride. Sorry for the change of plans \u2014 find another ride on the map.').catch(() => null);
        await sendPush(await riderIds(id), { title: 'Ride cancelled', body: shortRoute(ride) + ' was cancelled by the host. Find another ride on the map.', tab: 'trips' });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('[API] Ride Delete Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
