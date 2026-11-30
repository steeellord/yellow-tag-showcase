export const dynamic = "force-dynamic";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

const MASTER_ADMIN_EMAIL = 'admin@example.com';

async function isMasterAdmin(req: Request) {
    const userId = await getDbUserId();
    if (!userId) return false;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    return user?.role === 'ADMIN' && user?.email === MASTER_ADMIN_EMAIL;
}

// GET: Fetch the latest active broadcast.
// For signed-in users, checks DB acknowledgement — returns null if already acked.
// For guests, returns the broadcast and lets the client handle localStorage.
export async function GET(req: Request) {
    try {
        const now = new Date();
        const broadcast = await prisma.globalBroadcast.findFirst({
            where: {
                isActive: true,
                startsAt: { lte: now },
                OR: [
                    { expiresAt: null },
                    { expiresAt: { gte: now } }
                ]
            },
            orderBy: { createdAt: 'desc' },
        });

        if (!broadcast) {
            return NextResponse.json({ broadcast: null });
        }

        // Check if signed-in user has already acknowledged this broadcast
        const userId = await getDbUserId();
        if (userId) {
            const ack = await prisma.broadcastAck.findUnique({
                where: { userId_broadcastId: { userId, broadcastId: broadcast.id } }
            });
            // Already acknowledged — don't show again
            if (ack) return NextResponse.json({ broadcast: null });
        }

        return NextResponse.json({ broadcast });
    } catch (error) {
        console.error('Broadcast GET Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// POST: Create a new broadcast (Admin Only)
export async function POST(req: Request) {
    if (!await isMasterAdmin(req)) {
        return NextResponse.json({ error: 'Unauthorized: Master Admin only' }, { status: 403 });
    }

    try {
        const body = await req.json();
        const { title, message, imageUrl, startsAt, expiresAt, isPersistent } = body;

        if (!title || !message) {
            return NextResponse.json({ error: 'Title and Message are required' }, { status: 400 });
        }

        // Deactivate previous broadcasts
        await prisma.globalBroadcast.updateMany({
            where: { isActive: true },
            data: { isActive: false }
        });

        const broadcast = await prisma.globalBroadcast.create({
            data: {
                title,
                message,
                imageUrl,
                isActive: true,
                startsAt: startsAt ? new Date(startsAt) : new Date(),
                expiresAt: expiresAt ? new Date(expiresAt) : null,
                isPersistent: isPersistent !== undefined ? isPersistent : true
            }
        });

        return NextResponse.json({ success: true, broadcast });
    } catch (error) {
        console.error('Broadcast POST Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// DELETE: Deactivate all broadcasts (Admin Only)
export async function DELETE(req: Request) {
    if (!await isMasterAdmin(req)) {
        return NextResponse.json({ error: 'Unauthorized: Master Admin only' }, { status: 403 });
    }

    try {
        await prisma.globalBroadcast.updateMany({
            where: { isActive: true },
            data: { isActive: false }
        });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Broadcast DELETE Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
