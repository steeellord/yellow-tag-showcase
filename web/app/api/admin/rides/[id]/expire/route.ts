import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// Host marks their own ride as completed/left. The ride is treated as
// expired from this point on and no longer appears in the open listing.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { id: rideId } = await params;

        const ride = await prisma.rideOffer.findUnique({ where: { id: rideId } });
        if (!ride) {
            return NextResponse.json({ error: 'Ride not found' }, { status: 404 });
        }
        if (ride.hostId !== userId) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        if (ride.status !== 'OPEN' && ride.status !== 'FULL') {
            return NextResponse.json({ error: `Ride is already ${ride.status}` }, { status: 400 });
        }

        const updatedRide = await prisma.rideOffer.update({
            where: { id: rideId },
            data: { status: 'COMPLETED' },
        });

        return NextResponse.json({ success: true, ride: updatedRide });
    } catch (error) {
        console.error('[API] Expire Ride Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
