import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { cleanupExpiredRideChats, RIDE_CHAT_PREFIX } from '@/lib/ride-chat';

export const dynamic = 'force-dynamic';

// Conversations route — returns only real DM/group conversations.
// Ride-based virtual conversations have been removed with the ride system.
export async function GET(request: Request) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Ride group chats close one day after the ride.
        await cleanupExpiredRideChats(userId).catch(() => null);

        const realConversations = await prisma.conversation.findMany({
            where: {
                participants: { some: { userId } }
            },
            include: {
                participants: {
                    include: {
                        user: {
                            select: { id: true, name: true, avatarSeed: true }
                        }
                    }
                },
                messages: {
                    take: 1,
                    orderBy: { createdAt: 'desc' }
                }
            },
            orderBy: { lastMessageAt: 'desc' }
        });

        // Ride group chats are named after their ride.
        const rideIds = realConversations.filter((c) => c.id.startsWith(RIDE_CHAT_PREFIX)).map((c) => c.id.slice(RIDE_CHAT_PREFIX.length));
        const chatRides = rideIds.length
          ? await prisma.rideOffer.findMany({ where: { id: { in: rideIds } }, select: { id: true, origin: true, destination: true, departureTime: true } })
          : [];
        const rideById = new Map(chatRides.map((r) => [r.id, r]));
        const shortPlace = (p: string) => p.split(',')[0].trim();

        // Real unread counts: messages from other participants sent after
        // this user's lastReadAt in that conversation. The BottomNav badge
        // reads isUnread per conversation, so both the per-conversation
        // flag/count and the top-level total are returned.
        const unreadByConversation = new Map<string, number>();
        await Promise.all(
            realConversations.map(async (conv) => {
                const self = conv.participants.find((p) => p.userId === userId);
                const count = await prisma.message.count({
                    where: {
                        conversationId: conv.id,
                        senderId: { not: userId },
                        createdAt: { gt: self?.lastReadAt ?? new Date(0) },
                    },
                });
                unreadByConversation.set(conv.id, count);
            }),
        );

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const conversations = realConversations.map((conv: any) => {
            const otherParticipant = conv.participants.find((p: any) => p.userId !== userId);
            const otherUser = otherParticipant?.user;
            const lastMsg = conv.messages[0];
            const unreadCount = unreadByConversation.get(conv.id) ?? 0;

            const ride = conv.id.startsWith(RIDE_CHAT_PREFIX) ? rideById.get(conv.id.slice(RIDE_CHAT_PREFIX.length)) : undefined;
            return {
                id: conv.id,
                type: conv.type,
                name: ride ? shortPlace(ride.origin) + ' → ' + shortPlace(ride.destination) : (otherUser?.name || 'User'),
                subText: null,
                photoUrl: null,
                otherUser: ride ? null : otherUser,
                lastMessage: lastMsg ? {
                    content: lastMsg.content,
                    senderId: lastMsg.senderId,
                    createdAt: lastMsg.createdAt
                } : null,
                updatedAt: conv.lastMessageAt,
                isUnread: unreadCount > 0,
                unreadCount,
              rideId: ride?.id ?? null,
              departureTime: ride?.departureTime ?? null,
              members: ride ? conv.participants.map((p: any) => p.user) : null,
            };
        });

        const unreadCount = conversations.reduce((sum, c) => sum + c.unreadCount, 0);

        return NextResponse.json({ conversations, unreadCount });
    } catch (error) {
        console.error('Error fetching conversations:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
