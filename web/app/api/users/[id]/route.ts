import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

// Public profile card: only fields that are already visible on rides
// (name, avatar, course, trust score) plus real ride counts. No email,
// phone or registration number.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        if (typeof id !== 'string' || id.length > 64) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }
        const user = await prisma.user.findUnique({
            where: { id },
            select: {
                id: true,
                name: true,
                trustScore: true,
                gender: true,
                createdAt: true,
                avatarSeed: true,
                dept: true,
                year: true,
                isStudent: true,
                isBanned: true,
            },
        });

        if (!user || user.isBanned) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        const [ridesHosted, ridesTaken] = await Promise.all([
            prisma.rideOffer.count({ where: { hostId: id, status: { not: 'CANCELLED' } } }),
            prisma.rideRequest.count({ where: { requesterId: id, status: 'APPROVED' } }),
        ]);

        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { isBanned, ...publicUser } = user;
        return NextResponse.json({
            user: {
                ...publicUser,
                stats: { ridesHosted, ridesTaken },
            },
        });
    } catch (error) {
        console.error('Error fetching user:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
