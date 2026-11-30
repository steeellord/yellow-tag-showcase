export const dynamic = "force-dynamic";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

const MASTER_ADMIN_EMAIL = 'admin@example.com';

async function isAdmin(req: Request) {
    const userId = await getDbUserId();
    if (!userId) return false;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    // Check role or explicit email
    return user?.role === 'ADMIN' || user?.email === MASTER_ADMIN_EMAIL;
}

export async function GET(req: Request) {
    if (!await isAdmin(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q') || '';
    const filter = searchParams.get('filter') || 'ALL'; // ALL, BANNED, VERIFIED

    try {
        const whereClause: any = {};

        // Search Logic
        if (query) {
            whereClause.OR = [
                { name: { contains: query, mode: 'insensitive' } },
                { email: { contains: query, mode: 'insensitive' } },
                { registrationNumber: { contains: query, mode: 'insensitive' } },
                { phone: { contains: query, mode: 'insensitive' } }
            ];
        }

        // Filter Logic
        if (filter === 'BANNED') {
            whereClause.isBanned = true;
        } else if (filter === 'VERIFIED') {
            whereClause.isProfileComplete = true; // Use appropriate verification flag
        }

        const users = await prisma.user.findMany({
            where: whereClause,
            orderBy: { createdAt: 'desc' },
            take: 50,
        });

        return NextResponse.json({ users });
    } catch (error) {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
