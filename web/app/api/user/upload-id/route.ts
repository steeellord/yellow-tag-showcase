export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { getDbUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { writeFile, mkdir } from 'fs/promises';
import { join } from 'path';

// POST: Accept a compressed WebP image and store it.
// The client already compresses to WebP at max 720px / 75% quality before upload.
// Server saves to /public/uploads/id-cards/ and returns the public URL.
export async function POST(request: Request) {
    try {
        const userId = await getDbUserId();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const formData = await request.formData();
        const file = formData.get('file') as File | null;

        if (!file) {
            return NextResponse.json({ error: 'No file provided' }, { status: 400 });
        }

        // Basic validation
        const allowedTypes = ['image/webp', 'image/jpeg', 'image/png'];
        if (!allowedTypes.includes(file.type)) {
            return NextResponse.json({ error: 'Invalid file type. Only images allowed.' }, { status: 400 });
        }

        // 5MB max (client already compressed, this is a safety net)
        if (file.size > 5 * 1024 * 1024) {
            return NextResponse.json({ error: 'File too large (max 5MB)' }, { status: 400 });
        }

        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);

        // Save to /public/uploads/id-cards/<userId>.webp
        // Using userId as filename prevents duplicate files per user
        const uploadDir = join(process.cwd(), 'public', 'uploads', 'id-cards');
        await mkdir(uploadDir, { recursive: true });

        const filename = `${userId}.webp`;
        const filepath = join(uploadDir, filename);
        await writeFile(filepath, buffer);

        // Public URL
        const url = `/uploads/id-cards/${filename}`;

        // Update user record
        await prisma.user.update({
            where: { id: userId },
            data: { idCardImageUrl: url }
        });

        return NextResponse.json({ success: true, url });
    } catch (error) {
        console.error('[API] Upload ID Error:', error);
        return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
    }
}
