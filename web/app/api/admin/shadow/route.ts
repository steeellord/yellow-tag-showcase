export const dynamic = "force-dynamic";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

const MASTER_ADMIN_EMAIL = 'admin@example.com';

async function isAdmin(req: Request) {
    const userId = await getDbUserId();
    if (!userId) return false;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    return user?.role === 'ADMIN' || user?.email === MASTER_ADMIN_EMAIL;
}

export async function GET(req: Request) {
    if (!await isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    return NextResponse.json({ error: 'Use dynamic route' });
}
