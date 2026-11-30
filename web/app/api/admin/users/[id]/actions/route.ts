import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin, isMasterAdmin } from '@/lib/admin';

export const dynamic = 'force-dynamic';

const ACTIONS = ['BAN', 'VERIFY', 'FORCE_LOGOUT', 'RESET_FLAGS', 'DELETE'] as const;

// Admin moderation on one user. Server-side role check, an allow-list of
// actions, typed values, and no admin can ban/delete the master admin or
// themselves. Errors never echo internals back to the client.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const admin = await requireAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const { id: userId } = await params;
    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    // VERIFY without a value means "verify" (older app builds send none).
    const value = body?.value === undefined && body?.action === 'VERIFY' ? true : body?.value;

    if (typeof action !== 'string' || !(ACTIONS as readonly string[]).includes(action)) {
        return NextResponse.json({ error: 'Invalid Action' }, { status: 400 });
    }
    if ((action === 'BAN' || action === 'VERIFY') && typeof value !== 'boolean') {
        return NextResponse.json({ error: 'value must be true or false' }, { status: 400 });
    }

    try {
        const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true } });
        if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 });
        if ((action === 'BAN' || action === 'DELETE') && (target.id === admin.id || isMasterAdmin(target))) {
            return NextResponse.json({ error: 'You cannot do that to this account' }, { status: 403 });
        }

        let updatedUser;
        switch (action) {
            case 'BAN':
                updatedUser = await prisma.user.update({ where: { id: userId }, data: { isBanned: value, ...(value ? { tokenVersion: { increment: 1 } } : {}) } });
                break;
            case 'VERIFY':
                updatedUser = await prisma.user.update({ where: { id: userId }, data: { isProfileComplete: value } });
                break;
            case 'FORCE_LOGOUT':
                updatedUser = await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
                break;
            case 'RESET_FLAGS':
                updatedUser = await prisma.user.update({ where: { id: userId }, data: { trustScore: 100 } });
                break;
            case 'DELETE':
                updatedUser = await prisma.user.delete({ where: { id: userId } });
                break;
        }

        return NextResponse.json({
            success: true,
            user: updatedUser ? { id: updatedUser.id, isBanned: updatedUser.isBanned, isProfileComplete: updatedUser.isProfileComplete, trustScore: updatedUser.trustScore } : null,
        });
    } catch (error) {
        console.error('ADMIN USER ACTION ERROR:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
