import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params; // Ride ID
        const userId = await getDbUserId();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await request.json();
        const { otp, passengerId } = body;

        if (!otp || !passengerId) {
            return NextResponse.json({ error: 'Missing OTP or Passenger ID' }, { status: 400 });
        }

        const ride = await prisma.rideOffer.findUnique({ where: { id } });
        if (!ride) return NextResponse.json({ error: 'Ride not found' }, { status: 404 });

        // Only the host can verify passengers on their ride.
        if (ride.hostId !== userId) {
            return NextResponse.json({ error: 'Only the host can verify passengers' }, { status: 403 });
        }

        const rideRequest = await prisma.rideRequest.findFirst({
            where: {
                rideId: id,
                requesterId: passengerId,
                status: 'APPROVED',
            },
        });

        if (!rideRequest) {
            return NextResponse.json({ error: 'Request not found or not approved' }, { status: 404 });
        }

        if (rideRequest.otp !== otp) {
            return NextResponse.json({ error: 'Invalid OTP' }, { status: 400 });
        }

        const updatedRequest = await prisma.rideRequest.update({
            where: { id: rideRequest.id },
            data: { isBoarded: true },
        });

        return NextResponse.json({ success: true, request: updatedRequest });
    } catch (error) {
        console.error('[API] Verify Passenger Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
