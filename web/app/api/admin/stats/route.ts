export const dynamic = "force-dynamic";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin';

export async function GET() {
    if (!await requireAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    try {
        const now = new Date();
        const [totalUsers, bannedUsers, totalReports, totalMessages, activeRides, completedRides, totalRides, pendingRequests] = await Promise.all([
            prisma.user.count(),
            prisma.user.count({ where: { isBanned: true } }),
            prisma.report.count(),
            prisma.message.count(),
            prisma.rideOffer.count({ where: { status: 'OPEN', departureTime: { gt: now } } }),
            prisma.rideOffer.count({ where: { status: { not: 'CANCELLED' }, departureTime: { lte: now } } }),
            prisma.rideOffer.count(),
            prisma.rideRequest.count({ where: { status: 'PENDING' } }),
        ]);

        return NextResponse.json({
            stats: { totalUsers, bannedUsers, activeRides, completedRides, totalRides, pendingRequests, totalReports, totalMessages },
        });
    } catch (error) {
        console.error('Stats API Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
