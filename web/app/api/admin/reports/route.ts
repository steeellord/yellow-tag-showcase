import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export async function GET() {
    const admin = await requireAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    try {
        const reports = await prisma.report.findMany({
            orderBy: { createdAt: 'desc' },
            take: 50,
            include: {
                reportedUser: { select: { id: true, name: true, email: true } },
            },
        });

        const reporterIds = [...new Set(reports.map((r) => r.reporterId))];
        const reporters = await prisma.user.findMany({
            where: { id: { in: reporterIds } },
            select: { id: true, name: true, email: true },
        });
        const reportersById = new Map(reporters.map((u) => [u.id, u]));

        return NextResponse.json({
            reports: reports.map((r) => ({
                id: r.id,
                reason: r.reason,
                createdAt: r.createdAt,
                reporter: reportersById.get(r.reporterId) ?? {
                    id: r.reporterId,
                    name: null,
                    email: null,
                },
                reportedUser: r.reportedUser,
            })),
        });
    } catch (error) {
        console.error('[API] Admin Reports Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
