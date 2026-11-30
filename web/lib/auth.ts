import { auth } from "@clerk/nextjs/server";
import { currentUser } from "@clerk/nextjs/server";
import prisma from "@/lib/prisma";

// Bridges Clerk authentication with the internal DB user record.
// On first sign-in, auto-creates the DB user from Clerk data.
//
// Lookup order: providerId first (stable across email changes), then email
// for accounts created before providerId was recorded. The create path uses
// an upsert on providerId so two parallel first-requests cannot create
// duplicate rows. Banned users get null here, so no API route can serve
// them, even though the ban is also surfaced client-side.
export async function getDbUserId(): Promise<string | null> {
    const { userId: clerkId } = await auth();

    if (!clerkId) return null;

    try {
        const byProvider = await prisma.user.findUnique({ where: { providerId: clerkId } });
        if (byProvider) {
            if (byProvider.isBanned) return null;
            return byProvider.id;
        }

        const clerkUser = await currentUser();
        const email = clerkUser?.emailAddresses[0]?.emailAddress;
        if (!email) return null;

        // Account exists under this email but was never linked to Clerk:
        // link it instead of creating a second row.
        const byEmail = await prisma.user.findUnique({ where: { email } });
        if (byEmail) {
            if (byEmail.isBanned) return null;
            if (!byEmail.providerId) {
                await prisma.user.update({
                    where: { id: byEmail.id },
                    data: { providerId: clerkId },
                });
            }
            return byEmail.id;
        }

        // Auto-create user on first sign-in. Upsert on providerId makes
        // this safe when two requests race on a brand-new account; if the
        // email unique constraint still trips (created via another path),
        // fall back to the row that won the race.
        try {
            const created = await prisma.user.upsert({
                where: { providerId: clerkId },
                update: {},
                create: {
                    id: crypto.randomUUID(),
                    email,
                    name: clerkUser.fullName || 'New User',
                    trustScore: 100,
                    gender: 'PREFER_NOT_TO_SAY',
                    provider: 'clerk',
                    providerId: clerkId,
                },
            });
            if (created.isBanned) return null;
            return created.id;
        } catch {
            const raced = await prisma.user.findUnique({ where: { email } });
            if (raced && !raced.isBanned) return raced.id;
            return null;
        }
    } catch (e) {
        console.error('[Auth] Clerk-DB Bridge Error:', e);
        return null;
    }
}
