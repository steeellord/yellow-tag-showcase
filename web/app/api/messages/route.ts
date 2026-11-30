import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { sendPush } from '@/lib/push';
import { getSystemSetting, SYSTEM_KEYS } from '@/lib/system';

export const dynamic = 'force-dynamic';

// This route handles messages for a conversation (by conversationId).
// Legacy ride-based messages (rideId) have been removed with the ride system.

export async function GET(request: Request) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const conversationId = searchParams.get('conversationId');
        const cursor = searchParams.get('cursor');

        if (!conversationId) {
            return NextResponse.json({ error: 'conversationId required' }, { status: 400 });
        }

        // Security: Verify user is a participant in this conversation
        const participant = await prisma.conversationParticipant.findUnique({
            where: { conversationId_userId: { conversationId, userId } }
        });

        if (!participant) {
            return NextResponse.json({ error: 'Forbidden: Not a member of this conversation.' }, { status: 403 });
        }

        const messages = await prisma.message.findMany({
            where: { conversationId },
            take: 50,
            skip: cursor ? 1 : 0,
            cursor: cursor ? { id: cursor } : undefined,
            orderBy: { createdAt: 'asc' },
            include: {
                sender: {
                    select: { id: true, name: true, avatarSeed: true }
                }
            }
        });

        return NextResponse.json({ messages });
    } catch (error) {
        console.error('Error fetching messages:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const isChatDisabled = await getSystemSetting(SYSTEM_KEYS.DISABLE_CHAT);
        if (isChatDisabled) {
            const user = await prisma.user.findUnique({ where: { id: userId } });
            if (user?.role !== 'ADMIN') {
                return NextResponse.json({ error: 'Chat is temporarily disabled by admin.' }, { status: 503 });
            }
        }

        const body = await request.json().catch(() => ({}));
        const { conversationId, content } = body;

        if (typeof conversationId !== 'string' || typeof content !== 'string') {
          return NextResponse.json({ error: 'Missing conversationId or content' }, { status: 400 });
        }
        // Anti-spam: real text only, bounded length, and a per-user rate limit.
        const text = content.trim();
        if (!text) {
          return NextResponse.json({ error: 'Message is empty' }, { status: 400 });
        }
        if (text.length > 2000) {
          return NextResponse.json({ error: 'Message is too long (max 2000 characters)' }, { status: 400 });
        }
        const sentLastMinute = await prisma.message.count({
          where: { senderId: userId, createdAt: { gt: new Date(Date.now() - 60_000) } },
        });
        if (sentLastMinute >= 20) {
          return NextResponse.json({ error: "You're sending messages too fast. Wait a moment and try again." }, { status: 429 });
        }

        // Security: Verify participant
        const participant = await prisma.conversationParticipant.findUnique({
            where: { conversationId_userId: { conversationId, userId } }
        });

        if (!participant) {
            return NextResponse.json({ error: 'Forbidden: Not a member of this conversation.' }, { status: 403 });
        }

        const message = await prisma.message.create({
            data: {
                content: text,
                senderId: userId,
                conversationId,
            },
            include: {
                sender: { select: { id: true, name: true } }
            }
        });

        // Update conversation's lastMessageAt
        await prisma.conversation.update({
            where: { id: conversationId },
            data: { lastMessageAt: new Date() }
        });

        // Push the message to everyone else in the conversation.
        const recipients = await prisma.conversationParticipant.findMany({
            where: { conversationId, userId: { not: userId } },
            select: { userId: true },
        });
        const senderName = message.sender?.name || 'Someone';
        const isRideChat = conversationId.startsWith('ride-');
        await sendPush(recipients.map((r) => r.userId), {
            title: isRideChat ? 'Ride chat' : senderName,
            body: isRideChat ? senderName.split(' ')[0] + ': ' + text : text,
            tab: 'inbox',
            threadId: conversationId,
        });

        return NextResponse.json({ message });
    } catch (error) {
        console.error('Error sending message:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
