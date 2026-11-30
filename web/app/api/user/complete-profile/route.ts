export const dynamic = "force-dynamic";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';

export async function POST(req: Request) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const { name, age, gender, registrationNumber } = body;

        if (!name || !age || !gender || !registrationNumber) {
            return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
        }

        // Check if user already has a uniqueId
        const existingUser = await prisma.user.findUnique({ where: { id: userId } });

        let uniqueIdUpdate = {};
        if (existingUser && !existingUser.uniqueId) {
            const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
            const generatedId = `${name.replace(/\s+/g, '')}-${randomSuffix}`; // Remove spaces
            uniqueIdUpdate = { uniqueId: generatedId };
        }

        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: {
                name,
                age: parseInt(age),
                gender,
                registrationNumber,
                isProfileComplete: true,
                ...uniqueIdUpdate
            }
        });

        // Actually, to respect "should not change", we should only set uniqueId if it's null.
        // Prisma update doesn't support "set if null" easily in one query without raw SQL or checking first.
        // Let's check first.

        /* 
           Refined logic:
           We'll do a check first.
        */

        return NextResponse.json({ success: true, user: updatedUser });

    } catch (error) {
        console.error('Profile update error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
