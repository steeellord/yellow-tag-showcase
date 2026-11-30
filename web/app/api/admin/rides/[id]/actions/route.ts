import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin';

export const dynamic = 'force-dynamic';

const ACTIONS = ['CANCEL', 'LOCK', 'DELETE'] as const;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const admin = await requireAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const { id: rideId } = await params;
    const { action } = await req.json();

    if (typeof action !== 'string' || !(ACTIONS as readonly string[]).includes(action)) {
        return NextResponse.json({ error: 'Invalid Action' }, { status: 400 });
    }

    try {
        const ride = await prisma.rideOffer.findUnique({ where: { id: rideId } });
        if (!ride) return NextResponse.json({ error: 'Ride not found' }, { status: 404 });

        switch (action) {
            case 'CANCEL':
                await prisma.rideOffer.update({
                    where: { id: rideId },
                    data: { status: 'CANCELLED' },
                });
                break;
            case 'LOCK':
                // Close the ride to new joins without cancelling it.
                await prisma.rideOffer.update({
                    where: { id: rideId },
                    data: { status: 'FULL' },
                });
                break;
            case 'DELETE':
                await prisma.rideOffer.delete({ where: { id: rideId } });
                break;
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('ADMIN RIDE ACTION ERROR:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
