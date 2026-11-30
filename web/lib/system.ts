import prisma from '@/lib/prisma';

export async function getSystemSetting(key: string): Promise<boolean> {
    try {
        const setting = await prisma.systemSetting.findUnique({
            where: { key }
        });
        return setting?.value === 'true';
    } catch (e) {
        console.error(`Failed to fetch system setting ${key}:`, e);
        return false;
    }
}

export const SYSTEM_KEYS = {
    MAINTENANCE_MODE: 'MAINTENANCE_MODE',
    PAUSE_NEW_RIDES: 'PAUSE_NEW_RIDES',
    DISABLE_CHAT: 'DISABLE_CHAT',
    ALLOW_GUEST_ACCESS: 'ALLOW_GUEST_ACCESS',
};
