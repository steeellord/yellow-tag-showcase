import { NextResponse } from 'next/server';
import { matchPopularLocation } from '@/lib/constants';
import {
    distanceKmToVit,
    geocodeSearchParams,
    rankGeocodeResults,
} from '@/lib/routing';

export const dynamic = 'force-dynamic';

// Server-side Nominatim proxy. Browsers cannot set the User-Agent header
// Nominatim's usage policy requires, and direct client calls had no
// caching or rate handling, so search goes through here instead.
//
// Why the proxy also ranks: Nominatim on its own returns wrong first
// results for the names this app lives on. "Katpadi Railway Station"
// used to come back as Ramapuram Railway Station, 15 km away, and
// "VIT Main Gate" returns nothing at all. So the order is:
//   1. canonical table (lib/constants.ts) — exact known places win;
//   2. Nominatim with a Vellore viewbox, bounded for campus-local
//      queries, falling back to unbounded when the box returns nothing;
//   3. results re-sorted nearest-to-VIT-first for campus-local queries,
//      so a far-away namesake never outranks the real campus result.
// Non-local queries (Chennai Airport, Bangalore) never get a bounded
// box, so they still resolve to the real far-away place.
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const USER_AGENT = 'YellowTag/1.0 (campus ride sharing)';

type CacheEntry = { at: number; results: unknown };
const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;

type NominatimRow = {
    display_name: string;
    lat: string;
    lon: string;
};

async function searchNominatim(
    q: string,
    bounded: boolean
): Promise<NominatimRow[]> {
    const { viewbox } = geocodeSearchParams(q);
    const params: Record<string, string> = {
        q,
        format: 'json',
        addressdetails: '1',
        limit: '8',
        countrycodes: 'in',
        viewbox,
    };
    if (bounded) params.bounded = '1';
    const url = `${NOMINATIM_URL}?${new URLSearchParams(params)}`;
    const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
    });
    if (!res.ok) throw new Error(`Nominatim ${res.status}`);
    const data: unknown = await res.json();
    return Array.isArray(data) ? (data as NominatimRow[]) : [];
}

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    if (q.length < 2) {
        return NextResponse.json({ error: 'Query must be at least 2 characters' }, { status: 400 });
    }
    if (q.length > 200) {
        return NextResponse.json({ error: 'Query too long' }, { status: 400 });
    }

    const key = q.toLowerCase();
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
        return NextResponse.json({ results: cached.results, cached: true });
    }

    // 1. Known place: answer from the canonical table, no network call.
    // A bare "vit" also lands here (shortest label match is VIT
    // University), which keeps the Pune VIT out of the first slot.
    const canonical = matchPopularLocation(q);
    if (canonical) {
        const results = [
            {
                label: `${canonical.label}, ${canonical.context}`,
                displayName: `${canonical.label}, ${canonical.context}`,
                lat: canonical.lat,
                lng: canonical.lng,
                distanceKm: Math.round(distanceKmToVit(canonical.lat, canonical.lng) * 10) / 10,
                source: 'popular',
            },
        ];
        cache.set(key, { at: Date.now(), results });
        return NextResponse.json({ results, cached: false });
    }

    try {
        // 2. Nominatim, biased to Vellore for campus-local queries.
        const { bounded } = geocodeSearchParams(q);
        let rows = await searchNominatim(q, bounded);
        let source = bounded ? 'nominatim-bounded' : 'nominatim';
        if (rows.length === 0 && bounded) {
            // Bounded box returned nothing (e.g. a real place just
            // outside it, or a misspelled campus name): retry unbounded
            // with the same viewbox as a ranking boost instead of
            // returning an empty list.
            rows = await searchNominatim(q, false);
            source = 'nominatim';
        }

        // 3. Re-sort campus-local queries nearest-to-VIT first.
        const ranked = rankGeocodeResults(
            q,
            rows.map((place) => ({
                label: place.display_name,
                displayName: place.display_name,
                lat: Number(place.lat),
                lng: Number(place.lon),
            }))
        );
        const results = ranked.slice(0, 5).map((r) => ({
            ...r,
            distanceKm: Math.round(distanceKmToVit(r.lat, r.lng) * 10) / 10,
            source,
        }));

        cache.set(key, { at: Date.now(), results });
        if (cache.size > CACHE_MAX_ENTRIES) {
            const oldest = cache.keys().next().value;
            if (oldest) cache.delete(oldest);
        }

        return NextResponse.json({ results, cached: false });
    } catch (error) {
        console.error('[API] Geocode Error:', error);
        return NextResponse.json({ error: 'Geocoding service unavailable' }, { status: 502 });
    }
}
