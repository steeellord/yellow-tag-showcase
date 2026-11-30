// Campus anchor: every distance ranking and map default is measured
// from here, so a search result is "near" only if it is near VIT Vellore.
export const VIT_CENTER = { lat: 12.9692, lng: 79.1559 };

// Viewbox around Vellore used to bias Nominatim searches. Format is
// "minLng,maxLat,maxLng,minLat" as Nominatim expects. It covers VIT,
// Katpadi, Vellore town and the bus stands — roughly lng 79.0-79.35,
// lat 12.85-13.05.
export const VELLORE_VIEWBOX = '79.0,13.05,79.35,12.85';

// Words that mark a query as campus-local. A query containing one of
// these is about VIT / Katpadi / Vellore; anything else (Chennai,
// Bengaluru, Hyderabad...) is a long-distance trip and must NOT be
// forced into the Vellore viewbox.
const LOCAL_QUERY_TOKENS = [
    'vit', 'vellore', 'katpadi', 'sjt', 'foodys', 'hostel',
    'green circle', 'cmc', 'chittoor', 'dharapadavedu',
    'sathuvachari', 'kosapet', 'fort', 'bus stand',
];

export function isCampusLocalQuery(query: string): boolean {
    const q = query.trim().toLowerCase();
    if (!q) return false;
    return LOCAL_QUERY_TOKENS.some((token) => q.includes(token));
}

// Straight-line distance from a point to the VIT campus, in kilometres.
export function distanceKmToVit(lat: number, lng: number): number {
    return haversineKm(VIT_CENTER.lat, VIT_CENTER.lng, lat, lng);
}

export interface GeocodeCandidate {
    lat: number;
    lng: number;
    [key: string]: unknown;
}

// Order Nominatim candidates the way the picker should show them.
// Campus-local queries: nearest to VIT first, so a far-away namesake
// (e.g. the Pune VIT, or a station 15 km away) never outranks the real
// campus result. Non-local queries keep Nominatim's own order, which is
// by importance and already puts e.g. Chennai Airport first.
export function rankGeocodeResults<T extends GeocodeCandidate>(
    query: string,
    results: T[]
): T[] {
    if (!isCampusLocalQuery(query)) return [...results];
    return [...results].sort(
        (a, b) => distanceKmToVit(a.lat, a.lng) - distanceKmToVit(b.lat, b.lng)
    );
}

// Parameters for one Nominatim search call. Campus-local queries get the
// Vellore viewbox with bounded=1 first; if that returns nothing the
// caller retries with bounded=false (same viewbox, boost only), so a
// real place just outside the box is still found. Non-local queries
// never use bounded=1 — the viewbox only boosts ranking — so "Chennai
// Airport" still resolves to Chennai, not to somewhere near Vellore.
export function geocodeSearchParams(query: string): {
    viewbox: string;
    bounded: boolean;
} {
    return { viewbox: VELLORE_VIEWBOX, bounded: isCampusLocalQuery(query) };
}

export interface RouteResult {
    coordinates: [number, number][]; // [lat, lng]
    distance: number; // meters
    duration: number; // seconds
}

export interface RouteSummary {
    distanceKm: number;
    durationMin: number;
    distance: number; // meters
    duration: number; // seconds
}

// Distance/duration only, without the full polyline. Use this when the
// caller only needs the numbers (price estimates, ride cards); use
// getRouteGeoJSON when the map also needs the road geometry.
export async function getRouteSummary(
    startLat: number,
    startLng: number,
    endLat: number,
    endLng: number
): Promise<RouteSummary | null> {
    const route = await getRouteGeoJSON(startLat, startLng, endLat, endLng);
    if (!route) return null;
    return {
        distanceKm: Math.round((route.distance / 1000) * 10) / 10,
        durationMin: Math.round(route.duration / 60),
        distance: route.distance,
        duration: route.duration,
    };
}

// Straight-line distance between two points, in kilometres. Used for
// proximity search (is this ride near the place the user picked?) —
// no network call, so it works offline and costs nothing.
export function haversineKm(
    aLat: number,
    aLng: number,
    bLat: number,
    bLng: number
): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(bLat - aLat);
    const dLng = toRad(bLng - aLng);
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h =
        sinLat * sinLat +
        Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * sinLng * sinLng;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export async function getRouteGeoJSON(
    startLat: number,
    startLng: number,
    endLat: number,
    endLng: number
): Promise<RouteResult | null> {
    // A NaN or out-of-range coordinate (e.g. from a bad geocode pick)
    // would make OSRM return an error and the map draw nothing; fail
    // fast here so callers fall back to the straight-line display.
    const coords = [startLat, startLng, endLat, endLng];
    if (coords.some((c) => !Number.isFinite(c))) return null;
    if (Math.abs(startLat) > 90 || Math.abs(endLat) > 90) return null;
    if (Math.abs(startLng) > 180 || Math.abs(endLng) > 180) return null;
    try {
        // OSRM expects {lng},{lat}
        const start = `${startLng},${startLat}`;
        const end = `${endLng},${endLat}`;
        const url = `https://router.project-osrm.org/route/v1/driving/${start};${end}?overview=full&geometries=geojson`;

        const response = await fetch(url);
        if (!response.ok) {
            throw new Error('Failed to fetch route');
        }

        const data = await response.json();
        if (!data.routes || data.routes.length === 0) {
            return null;
        }

        const route = data.routes[0];
        // OSRM returns [lng, lat], Leaflet needs [lat, lng]
        const coordinates = route.geometry.coordinates.map((coord: [number, number]) => [coord[1], coord[0]] as [number, number]);

        return {
            coordinates,
            distance: route.distance,
            duration: route.duration
        };
    } catch (error) {
        console.error('Error fetching route:', error);
        return null;
    }
}
