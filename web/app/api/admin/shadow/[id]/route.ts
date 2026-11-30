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

// Shadow mode: view messages for a conversation by conversationId.
// Previously used rideId — now uses conversationId since ride system is removed.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    if (!await isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const { id } = await params;
    const conversationId = id;

    try {
        const messages = await prisma.message.findMany({
            where: { conversationId },
            orderBy: { createdAt: 'asc' },
            include: {
                sender: {
                    select: { id: true, name: true, email: true }
                }
            }
        });

        return NextResponse.json({ messages });
    } catch (error) {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
