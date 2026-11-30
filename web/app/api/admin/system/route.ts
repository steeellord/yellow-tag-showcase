export const dynamic = "force-dynamic";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin';
import { SYSTEM_KEYS } from '@/lib/system';

const ALLOWED_KEYS = new Set<string>(Object.values(SYSTEM_KEYS));

export async function GET() {
    if (!await requireAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    try {
        const settings = await prisma.systemSetting.findMany();
        const settingsMap: Record<string, string> = {};
        for (const s of settings) settingsMap[s.key] = s.value;
        return NextResponse.json({ settings: settingsMap });
    } catch {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// Only the known switches can be written, with a boolean-ish value.
export async function POST(req: Request) {
    if (!await requireAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const key = body?.key;
    const value = String(body?.value);
    if (typeof key !== 'string' || !ALLOWED_KEYS.has(key)) {
        return NextResponse.json({ error: 'Unknown setting' }, { status: 400 });
    }
    if (value !== 'true' && value !== 'false') {
        return NextResponse.json({ error: 'value must be true or false' }, { status: 400 });
    }
    const description = typeof body?.description === 'string' ? body.description.slice(0, 200) : undefined;

    try {
        const setting = await prisma.systemSetting.upsert({
            where: { key },
            update: { value },
            create: { key, value, description },
        });
        return NextResponse.json({ success: true, setting });
    } catch {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
