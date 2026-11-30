import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

export async function POST(request: Request) {
    try {
        const userId = await getDbUserId();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { location } = await request.json();

        // Log Emergency (rideId field removed — ride system removed)
        await prisma.emergencyLog.create({
            data: {
                userId,
                location: location ? JSON.stringify(location) : null,
            }
        });

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { name: true, phone: true, trustedContacts: true }
        });

        if (user && user.trustedContacts.length > 0) {
            console.log(`[EMERGENCY] Sending alert for ${user.name} to:`, user.trustedContacts);
            console.log(`[EMERGENCY] Location:`, location);
            // In production: SendGrid / Twilio integration here
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error(error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
