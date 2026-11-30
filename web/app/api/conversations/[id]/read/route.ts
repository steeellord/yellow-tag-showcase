import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// Mark a conversation as read for the signed-in participant: moves their
// lastReadAt to now, which is what the conversations list counts unread
// messages against. Called when a chat is opened and when new messages
// arrive while it is open.
export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { id: conversationId } = await params;

        const participant = await prisma.conversationParticipant.findUnique({
            where: { conversationId_userId: { conversationId, userId } },
        });
        if (!participant) {
            return NextResponse.json({ error: 'Forbidden: Not a member of this conversation.' }, { status: 403 });
        }

        await prisma.conversationParticipant.update({
            where: { id: participant.id },
            data: { lastReadAt: new Date() },
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Error marking conversation read:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
