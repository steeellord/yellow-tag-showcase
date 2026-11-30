import { NextResponse } from 'next/server';
import { getSystemSetting, SYSTEM_KEYS } from '@/lib/system';

export const dynamic = 'force-dynamic';

export async function GET() {
    const maintenance = await getSystemSetting(SYSTEM_KEYS.MAINTENANCE_MODE);
    return NextResponse.json({ maintenance });
}
