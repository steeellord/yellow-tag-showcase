import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

export async function DELETE(request: Request) {
    try {
        const userId = await getDbUserId();

        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        await prisma.$transaction(async (tx) => {
            // 1. Delete Emergency Logs
            await tx.emergencyLog.deleteMany({ where: { userId } });

            // 2. Delete Notifications
            await tx.notification.deleteMany({ where: { userId } });

            // 3. Delete Messages sent by user
            await tx.message.deleteMany({ where: { senderId: userId } });

            // 4. Delete Ratings given and received
            await tx.rating.deleteMany({
                where: {
                    OR: [
                        { raterId: userId },
                        { ratedUserId: userId }
                    ]
                }
            });

            // 5. Delete Reports given and received
            await tx.report.deleteMany({
                where: {
                    OR: [
                        { reporterId: userId },
                        { reportedUserId: userId }
                    ]
                }
            });

            // 6. Delete Broadcast Acks
            await tx.broadcastAck.deleteMany({ where: { userId } });

            // 7. Remove user from conversation participants
            await tx.conversationParticipant.deleteMany({ where: { userId } });

            // 8. Finally, delete the User
            await tx.user.delete({ where: { id: userId } });
        });

        return NextResponse.json({ success: true, message: 'Account deleted successfully' });

    } catch (error) {
        console.error('[API] Delete User Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
