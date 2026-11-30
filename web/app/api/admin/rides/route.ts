import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin';
import { withLegacyFallback } from '@/lib/ride-legacy';

export const dynamic = 'force-dynamic';

const FILTERS = ['ALL', 'OPEN', 'FULL', 'COMPLETED', 'CANCELLED'] as const;

export async function GET(req: Request) {
    const admin = await requireAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const filter = searchParams.get('filter') || 'ALL';
    if (!(FILTERS as readonly string[]).includes(filter)) {
        return NextResponse.json({ error: 'Invalid filter' }, { status: 400 });
    }

    try {
        const where: { status?: string; departureTime?: { gt: Date } } = {};
        if (filter !== 'ALL') {
            where.status = filter;
            if (filter === 'OPEN') {
                where.departureTime = { gt: new Date() };
            }
        }

        // The request counts are fetched separately from the rides on
        // purpose: the counts read the RideRequest table, which has
        // drifted from the schema before, and a single query that joins
        // it turns that drift into a 500 for the whole admin list. A
        // counts failure only degrades the per-ride count, never the list.
        const rides = await prisma.rideOffer.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: 50,
            include: {
                host: { select: { id: true, name: true, email: true } },
            },
        });

        // Legacy rows carry their seats and total in the old columns, so
        // overlay them before responding — otherwise the admin list shows
        // 0/0 seats and "Price not set" for a ride that is neither.
        const fixed = await withLegacyFallback(rides);

        let requestsUnavailable = false;
        let countsByRide = new Map<string, number>();
        try {
            const grouped = await prisma.rideRequest.groupBy({
                by: ['rideId'],
                where: { rideId: { in: fixed.map((r) => r.id) } },
                _count: { _all: true },
            });
            countsByRide = new Map(grouped.map((g) => [g.rideId, g._count._all]));
        } catch (countsError) {
            console.error('[API] Admin Rides Counts Error:', countsError);
            requestsUnavailable = true;
        }

        const ridesWithCounts = fixed.map((ride) => ({
            ...ride,
            _count: { requests: countsByRide.get(ride.id) ?? 0 },
        }));
        return NextResponse.json({ rides: ridesWithCounts, requestsUnavailable });
    } catch (error) {
        console.error('[API] Admin Rides Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
