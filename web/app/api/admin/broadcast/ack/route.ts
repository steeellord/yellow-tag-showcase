export const dynamic = "force-dynamic";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

// POST: Record that the current user has acknowledged a broadcast.
// Idempotent — safe to call multiple times (upsert).
// For guests: this endpoint returns 401 — the client falls back to localStorage.
export async function POST(req: Request) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            // Guest users — no DB ack, client uses localStorage fallback
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const { broadcastId } = body;

        if (!broadcastId) {
            return NextResponse.json({ error: 'broadcastId is required' }, { status: 400 });
        }

        // Verify the broadcast exists before creating ack
        const broadcast = await prisma.globalBroadcast.findUnique({
            where: { id: broadcastId }
        });

        if (!broadcast) {
            return NextResponse.json({ error: 'Broadcast not found' }, { status: 404 });
        }

        // Upsert: create if not exists, do nothing if already acked
        await prisma.broadcastAck.upsert({
            where: { userId_broadcastId: { userId, broadcastId } },
            create: { userId, broadcastId },
            update: {}, // No update needed — already acked
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Broadcast Ack Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
