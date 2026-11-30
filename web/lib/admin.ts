import prisma from "@/lib/prisma";
import { getDbUserId } from "@/lib/auth";

export const MASTER_ADMIN_EMAIL =
    process.env.MASTER_ADMIN_EMAIL || 'admin@example.com';

type AdminCheckUser = {
    role?: string | null;
    email?: string | null;
} | null | undefined;

export function isAdmin(user: AdminCheckUser): boolean {
    if (!user) return false;
    return user.role === 'ADMIN' || user.email === MASTER_ADMIN_EMAIL;
}

export function isMasterAdmin(user: AdminCheckUser): boolean {
    if (!user) return false;
    return user.email === MASTER_ADMIN_EMAIL;
}

// Loads the signed-in DB user and checks the admin rule in one call.
// Returns null when there is no signed-in user or the user is not an admin.
export async function requireAdmin(): Promise<{ id: string; role: string; email: string } | null> {
    const userId = await getDbUserId();
    if (!userId) return null;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !isAdmin(user)) return null;
    return { id: user.id, role: user.role, email: user.email };
}
