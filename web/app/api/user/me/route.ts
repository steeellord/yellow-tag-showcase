import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { isNonEmptyString, normalizePhone } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;
// The profile verification form sends STUDENT/TEACHER. Only those two are
// ever accepted here — ADMIN can never be set through this endpoint.
const SELF_SERVICE_ROLES = ['STUDENT', 'TEACHER'] as const;

export async function GET() {
    try {
        // Distinguish "not signed in" from "signed in but the profile
        // could not be resolved": the old code answered { user: null } for
        // both, so a signed-in user whose DB row failed to load was shown
        // the signed-out screen (or spun forever waiting on a user that
        // would never arrive). Signed-out stays { user: null }; a failed
        // lookup for a signed-in user is a 503 the client can retry.
        const { userId: clerkId } = await auth();
        if (!clerkId) {
            return NextResponse.json({ user: null });
        }

        const userId = await getDbUserId();

        if (!userId) {
            return NextResponse.json(
                { error: 'Profile unavailable — please try again.' },
                { status: 503 },
            );
        }

        const user = await prisma.user.findUnique({
            where: { id: userId },
        });

        if (!user) {
            return NextResponse.json({ user: null });
        }

        const [ridesHosted, ridesJoined] = await Promise.all([
            prisma.rideOffer.count({ where: { hostId: userId } }),
            prisma.rideRequest.count({ where: { requesterId: userId, status: 'APPROVED' } }),
        ]);

        return NextResponse.json({
            user: { ...user, ridesHosted, ridesJoined },
        });
    } catch (error) {
        console.error('[API] Get Me Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function PUT(request: Request) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();

        // Explicit allow-list: only these fields can be changed by the user
        // themselves. Anything else in the body (role=ADMIN, isBanned,
        // trustScore, ...) is ignored, except role with a disallowed value,
        // which is rejected outright.
        const data: Record<string, unknown> = {};

        if (body.name !== undefined) {
            if (!isNonEmptyString(body.name, 100)) {
                return NextResponse.json({ error: 'Name must be 1-100 characters' }, { status: 400 });
            }
            data.name = body.name.trim();
        }
        if (body.dept !== undefined) {
            if (!isNonEmptyString(body.dept, 100)) {
                return NextResponse.json({ error: 'Department must be 1-100 characters' }, { status: 400 });
            }
            data.dept = body.dept.trim();
        }
        if (body.year !== undefined) {
            if (!isNonEmptyString(body.year, 20)) {
                return NextResponse.json({ error: 'Year must be 1-20 characters' }, { status: 400 });
            }
            data.year = body.year.trim();
        }
        if (body.phone !== undefined) {
            const phone = normalizePhone(body.phone);
            if (!phone) {
                return NextResponse.json({ error: 'Phone must be a valid Indian mobile number' }, { status: 400 });
            }
            data.phone = phone;
        }
        if (body.gender !== undefined) {
            if (typeof body.gender !== 'string' || !(GENDERS as readonly string[]).includes(body.gender)) {
                return NextResponse.json({ error: 'Gender must be MALE, FEMALE, OTHER or PREFER_NOT_TO_SAY' }, { status: 400 });
            }
            data.gender = body.gender;
        }
        if (body.registrationNumber !== undefined) {
            if (!isNonEmptyString(body.registrationNumber, 30)) {
                return NextResponse.json({ error: 'Registration number must be 1-30 characters' }, { status: 400 });
            }
            data.registrationNumber = body.registrationNumber.trim();
        }
        if (body.role !== undefined) {
            if (typeof body.role !== 'string' || !(SELF_SERVICE_ROLES as readonly string[]).includes(body.role)) {
                return NextResponse.json({ error: 'Role must be STUDENT or TEACHER' }, { status: 400 });
            }
            data.role = body.role;
        }
        if (body.avatarSeed !== undefined) {
            if (!isNonEmptyString(body.avatarSeed, 100)) {
                return NextResponse.json({ error: 'Avatar seed must be 1-100 characters' }, { status: 400 });
            }
            data.avatarSeed = body.avatarSeed.trim();
        }
        if (body.idCardImageUrl !== undefined) {
            if (!isNonEmptyString(body.idCardImageUrl, 500)) {
                return NextResponse.json({ error: 'ID card image URL must be 1-500 characters' }, { status: 400 });
            }
            data.idCardImageUrl = body.idCardImageUrl.trim();
        }

        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data,
        });

        const [ridesHosted, ridesJoined] = await Promise.all([
            prisma.rideOffer.count({ where: { hostId: userId } }),
            prisma.rideRequest.count({ where: { requesterId: userId, status: 'APPROVED' } }),
        ]);

        return NextResponse.json({
            user: { ...updatedUser, ridesHosted, ridesJoined },
        });
    } catch (error) {
        console.error('[API] Update Me Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
