import { NextResponse } from 'next/server';
import multiavatar from '@multiavatar/multiavatar';

export const runtime = 'edge'; // Optional: Use edge runtime for speed if supported, else Node

export async function GET(
    request: Request,
    { params }: { params: Promise<{ seed: string }> } // params is a Promise in Next.js 15+
) {
    const { seed } = await params;
    const svgCode = multiavatar(seed);

    return new NextResponse(svgCode, {
        headers: {
            'Content-Type': 'image/svg+xml',
            // Cache for 1 year (immutable) - browser will cache it locally
            'Cache-Control': 'public, max-age=31536000, immutable'
        }
    });
}
