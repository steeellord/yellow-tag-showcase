export const dynamic = "force-dynamic";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

async function isAdmin(req: Request) {
    const userId = await getDbUserId();
    if (!userId) return false;

    const user = await prisma.user.findUnique({
        where: { id: userId }
    });

    return user?.role === 'ADMIN';
}

export async function GET(req: Request) {
    if (!await isAdmin(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    try {
        const messages = await prisma.message.findMany({
            orderBy: { createdAt: 'desc' },
            include: {
                sender: true,
            }
        });
        return NextResponse.json({ messages });
    } catch (error) {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function DELETE(req: Request) {
    if (!await isAdmin(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    try {
        const { searchParams } = new URL(req.url);
        const messageId = searchParams.get('id');

        if (!messageId) {
            return NextResponse.json({ error: 'Message ID required' }, { status: 400 });
        }

        await prisma.message.delete({
            where: { id: messageId }
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function PUT(req: Request) {
    if (!await isAdmin(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    try {
        const body = await req.json();
        const { messageId, content } = body;

        await prisma.message.update({
            where: { id: messageId },
            data: { content }
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
