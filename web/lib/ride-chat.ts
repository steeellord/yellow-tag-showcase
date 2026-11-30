import prisma from '@/lib/prisma';

// One group chat per ride: the host plus every approved rider. Its id is
// derived from the ride id, so the chat for a ride is always findable and
// creating it is idempotent.
export const RIDE_CHAT_PREFIX = 'ride-';
export const rideChatId = (rideId: string) => RIDE_CHAT_PREFIX + rideId;

// Create the ride chat if needed and make its members match the ride:
// host + approved riders in, anyone who withdrew or was removed out.
export async function syncRideChat(rideId: string): Promise<string | null> {
  const ride = await prisma.rideOffer.findUnique({
    where: { id: rideId },
    select: {
      id: true,
      hostId: true,
      requests: { where: { status: 'APPROVED' }, select: { requesterId: true } },
    },
  });
  if (!ride) return null;

  const id = rideChatId(ride.id);
  await prisma.conversation.upsert({
    where: { id },
    update: {},
    create: { id, type: 'GROUP' },
  });

  const members = [ride.hostId, ...ride.requests.map((r) => r.requesterId)];
  await prisma.conversationParticipant.createMany({
    data: members.map((userId) => ({ conversationId: id, userId })),
    skipDuplicates: true,
  });
  await prisma.conversationParticipant.deleteMany({
    where: { conversationId: id, userId: { notIn: members } },
  });
  return id;
}

// Ride chats disappear one day after the ride leaves (cancelled rides too,
// so members still see the cancellation notice). Cascade removes the rest.
export async function cleanupExpiredRideChats(userId: string): Promise<void> {
  const memberships = await prisma.conversationParticipant.findMany({
    where: { userId, conversationId: { startsWith: RIDE_CHAT_PREFIX } },
    select: { conversationId: true },
  });
  if (memberships.length === 0) return;

  const rideIds = memberships.map((m) => m.conversationId.slice(RIDE_CHAT_PREFIX.length));
  const rides = await prisma.rideOffer.findMany({
    where: { id: { in: rideIds } },
    select: { id: true, departureTime: true, status: true },
  });
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const alive = new Set(
    rides.filter((r) => r.departureTime.getTime() > cutoff).map((r) => r.id),
  );
  const expired = rideIds.filter((id) => !alive.has(id)).map(rideChatId);
  if (expired.length > 0) {
    await prisma.conversation.deleteMany({ where: { id: { in: expired } } });
  }
}

// What each member pays right now (host + seats taken), as the server
// computes it everywhere else. Null when no total cost is set.
export async function memberFare(rideId: string): Promise<string | null> {
  const ride = await prisma.rideOffer.findUnique({ where: { id: rideId }, select: { totalTripCost: true, seatsTaken: true } });
  const total = ride?.totalTripCost ?? 0;
  if (!ride || !(total > 0)) return null;
  return '₹' + Math.round(total / (1 + Math.max(0, ride.seatsTaken))).toLocaleString('en-IN');
}

// Post a short notice into a ride's group chat, if the chat exists.
// Notices start with ℹ️ so the app renders them as centred system
// lines; on the web they read naturally as text.
export async function postRideNotice(rideId: string, senderId: string, text: string): Promise<void> {
  const id = rideChatId(rideId);
  const chat = await prisma.conversation.findUnique({ where: { id }, select: { id: true } });
  if (!chat) return;
  await prisma.message.create({ data: { conversationId: id, senderId, content: 'ℹ️ ' + text.slice(0, 500) } });
  await prisma.conversation.update({ where: { id }, data: { lastMessageAt: new Date() } });
}
