import { randomInt } from 'crypto';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getDbUserId } from '@/lib/auth';
import { syncRideChat, postRideNotice, memberFare } from '@/lib/ride-chat';
import { sendPush } from '@/lib/push';

export const dynamic = 'force-dynamic';

// Seats are reserved when a passenger joins (see rides/[id]/join), so
// approving only flips the status and issues the boarding OTP. Rejecting
// or deleting a request that held a seat frees that seat again, in the
// same transaction as the status change.

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id: requestId } = await params; // This is the request ID, not ride ID
        const userId = await getDbUserId();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { status } = await request.json(); // "APPROVED" or "REJECTED"
        if (status !== 'APPROVED' && status !== 'REJECTED') {
            return NextResponse.json({ error: 'Status must be APPROVED or REJECTED' }, { status: 400 });
        }

        const rideRequest = await prisma.rideRequest.findUnique({
            where: { id: requestId },
            include: { ride: true },
        });
        if (!rideRequest) return NextResponse.json({ error: 'Request not found' }, { status: 404 });

        // Only the host can manage requests
        if (rideRequest.ride.hostId !== userId) {
            return NextResponse.json({ error: 'Only the host can manage requests' }, { status: 403 });
        }
        if (rideRequest.status !== 'PENDING') {
            return NextResponse.json({ error: `Request is already ${rideRequest.status}` }, { status: 400 });
        }

        if (status === 'APPROVED') {
            const otp = randomInt(1000, 10000).toString();
            const updated = await prisma.rideRequest.updateMany({
                where: { id: requestId, status: 'PENDING' },
                data: { status: 'APPROVED', otp },
            });
            if (updated.count === 0) {
                return NextResponse.json({ error: 'Request was already handled' }, { status: 400 });
            }
            // Approved riders join the ride group chat straight away.
            await syncRideChat(rideRequest.rideId).catch(() => null);
            const joinedName = rideRequest.userName || 'A rider';
            const fareNow = await memberFare(rideRequest.rideId);
            await postRideNotice(rideRequest.rideId, rideRequest.requesterId, joinedName + ' joined the ride' + (fareNow ? ' \u00b7 fare is now ' + fareNow + ' each' : '')).catch(() => null);
            await sendPush([rideRequest.requesterId], { title: "You're in! \ud83c\udf89", body: rideRequest.ride.origin.split(',')[0] + ' \u2192 ' + rideRequest.ride.destination.split(',')[0] + ' is confirmed. Say hi in the ride chat.', tab: 'trips' });
        } else {
            await prisma.$transaction(async (tx) => {
                const updated = await tx.rideRequest.updateMany({
                    where: { id: requestId, status: 'PENDING' },
                    data: { status: 'REJECTED' },
                });
                if (updated.count === 0) {
                    throw new Error('ALREADY_HANDLED');
                }
                await tx.rideOffer.updateMany({
                    where: { id: rideRequest.rideId, seatsTaken: { gte: rideRequest.seats } },
                    data: { seatsTaken: { decrement: rideRequest.seats } },
                });
            }).catch((e) => {
                if (e instanceof Error && e.message === 'ALREADY_HANDLED') {
                    throw e;
                }
                throw e;
            });
        }

        if (status === 'REJECTED') {
            await sendPush([rideRequest.requesterId], { title: 'Request declined', body: rideRequest.ride.origin.split(',')[0] + ' \u2192 ' + rideRequest.ride.destination.split(',')[0] + ' \u2014 the host couldn\'t take you this time. Try another ride!', tab: 'trips' });
        }
        return NextResponse.json({ success: true });
    } catch (error) {
        if (error instanceof Error && error.message === 'ALREADY_HANDLED') {
            return NextResponse.json({ error: 'Request was already handled' }, { status: 400 });
        }
        console.error('[API] Request Action Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id: requestId } = await params;
        const userId = await getDbUserId();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const rideRequest = await prisma.rideRequest.findUnique({
            where: { id: requestId },
            include: { ride: true },
        });
        if (!rideRequest) return NextResponse.json({ error: 'Request not found' }, { status: 404 });

        // The requester or the host can cancel it
        if (rideRequest.requesterId !== userId && rideRequest.ride.hostId !== userId) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const heldSeat = rideRequest.status === 'PENDING' || rideRequest.status === 'APPROVED';

        await prisma.$transaction(async (tx) => {
            await tx.rideRequest.delete({ where: { id: requestId } });
            if (heldSeat) {
                await tx.rideOffer.updateMany({
                    where: { id: rideRequest.rideId, seatsTaken: { gte: rideRequest.seats } },
                    data: { seatsTaken: { decrement: rideRequest.seats } },
                });
            }
        });
        // Leaving the ride also removes them from its group chat.
        await syncRideChat(rideRequest.rideId).catch(() => null);
        if (rideRequest.status === 'APPROVED') {
            const leftName = rideRequest.userName || 'A rider';
            const fareAfter = await memberFare(rideRequest.rideId);
            await postRideNotice(rideRequest.rideId, rideRequest.requesterId, leftName + ' left the ride' + (fareAfter ? ' \u00b7 fare is now ' + fareAfter + ' each' : '')).catch(() => null);
        }
        if (userId === rideRequest.requesterId) {
            await sendPush([rideRequest.ride.hostId], { title: (rideRequest.userName || 'A rider') + (rideRequest.status === 'APPROVED' ? ' left your ride' : ' withdrew their request'), body: rideRequest.ride.origin.split(',')[0] + ' \u2192 ' + rideRequest.ride.destination.split(',')[0], tab: 'trips' });
        } else {
            await sendPush([rideRequest.requesterId], { title: 'Removed from ride', body: rideRequest.ride.origin.split(',')[0] + ' \u2192 ' + rideRequest.ride.destination.split(',')[0], tab: 'trips' });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('[API] Request Delete Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
