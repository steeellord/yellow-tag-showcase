// Shared client-side helpers for the Yellow Tag web app: API shapes,
// formatting, the route palette, fare suggestion and the avatar catalog.
// Everything here mirrors the iOS app so both look and behave the same.

export type Host = {
    id: string;
    name: string | null;
    trustScore?: number;
    gender?: string | null;
    avatarSeed?: string | null;
    dept?: string | null;
    year?: string | null;
    role?: string;
    isStudent?: boolean;
};

export type Pricing = {
    totalTripCost: number | null;
    memberCount: number;
    viewerPrice: number | null;
    memberPrice: number | null;
};

export type RideRequest = {
    id: string;
    rideId?: string;
    requesterId?: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
    seats: number;
    userName?: string | null;
    otp?: string | null;
    isBoarded?: boolean;
    createdAt?: string;
    requester?: Host;
    ride?: Ride;
};

export type Ride = {
    id: string;
    hostId: string;
    host?: Host;
    origin: string;
    destination: string;
    departureTime: string;
    vehicleType: string;
    vehicleModel?: string | null;
    vehicleNumber?: string | null;
    ac?: boolean;
    seats: number;
    seatsTaken: number;
    price?: number | null;
    totalTripCost?: number | null;
    genderPref?: string | null;
    notes?: string | null;
    status: string;
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
    contactNumber?: string | null;
    driverName?: string | null;
    pricing?: Pricing;
    requests?: RideRequest[];
    createdAt?: string;
};

export type Me = {
    id: string;
    name: string | null;
    email: string;
    role: string;
    dept?: string | null;
    year?: string | null;
    phone?: string | null;
    gender?: string | null;
    avatarSeed?: string | null;
    trustScore?: number;
    ridesHosted?: number;
    ridesJoined?: number;
    isProfileComplete?: boolean;
    registrationNumber?: string | null;
};

export const ADMIN_EMAIL = 'admin@example.com';
export const isAdminUser = (u?: { role?: string | null; email?: string | null } | null) =>
    !!u && (u.role === 'ADMIN' || u.email === ADMIN_EMAIL);

// MARK: - Fetch

export class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
        super(message);
        this.status = status;
    }
}

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
    const { json, ...rest } = init ?? {};
    const res = await fetch(url, {
        ...rest,
        headers: { ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(rest.headers ?? {}) },
        body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
    let data: unknown = null;
    try {
        data = await res.json();
    } catch {
        data = null;
    }
    if (!res.ok) {
        const msg = (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string')
            ? (data as { error: string }).error
            : `Something went wrong (${res.status})`;
        throw new ApiError(msg, res.status);
    }
    return data as T;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const swrFetcher = (url: string): Promise<any> => api(url);

// MARK: - Formatting

const IN = 'en-IN';

export function rupees(n: number | null | undefined): string {
    if (n === null || n === undefined || !Number.isFinite(n)) return '—';
    return '₹' + Math.round(n).toLocaleString(IN);
}

export const shortPlace = (p: string) => p.split(',')[0].trim();

export function sameDay(a: Date, b: Date) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function dayLabel(d: Date): string {
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    if (sameDay(d, now)) return 'Today';
    if (sameDay(d, tomorrow)) return 'Tomorrow';
    return d.toLocaleDateString(IN, { weekday: 'short', day: 'numeric', month: 'short' });
}

export const timeLabel = (d: Date) => d.toLocaleTimeString(IN, { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();

export function countdownLabel(d: Date): string | null {
    const s = (d.getTime() - Date.now()) / 1000;
    if (s <= 0) return null;
    if (s < 3600) return `in ${Math.max(1, Math.floor(s / 60))} min`;
    if (s < 86400) return `in ${Math.floor(s / 3600)} hr`;
    return null;
}

export function relativeLabel(iso: string | Date): string {
    const d = typeof iso === 'string' ? new Date(iso) : iso;
    const s = (Date.now() - d.getTime()) / 1000;
    if (s < 45) return 'now';
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
    return d.toLocaleDateString(IN, { day: 'numeric', month: 'short' });
}

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number) {
    const R = 6371;
    const dLat = ((bLat - aLat) * Math.PI) / 180;
    const dLng = ((bLng - aLng) * Math.PI) / 180;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
}

export const rideKm = (r: Pick<Ride, 'originLat' | 'originLng' | 'destLat' | 'destLng'>) =>
    haversineKm(r.originLat, r.originLng, r.destLat, r.destLng);

export function kmLabel(km: number) {
    const road = km * 1.3;
    return road < 10 ? `${Math.max(1, Math.round(road))} km` : `${Math.round(road / 5) * 5} km`;
}

export const seatsLeft = (r: Ride) => Math.max(0, r.seats - r.seatsTaken);
export const isOpenRide = (r: Ride) => r.status === 'OPEN' && new Date(r.departureTime).getTime() > Date.now() - 3600_000;

export function viewerPrice(r: Ride): number | null {
    if (r.pricing) return r.pricing.viewerPrice;
    const t = r.totalTripCost ?? 0;
    return t > 0 ? Math.round(t / (2 + r.seatsTaken)) : null;
}

export function memberPrice(r: Ride): number | null {
    if (r.pricing) return r.pricing.memberPrice;
    const t = r.totalTripCost ?? 0;
    return t > 0 ? Math.round(t / (1 + r.seatsTaken)) : null;
}

export const VEHICLES = [
    { value: 'CAR', title: 'Car', max: 6 },
    { value: 'AUTO', title: 'Auto', max: 3 },
    { value: 'BIKE', title: 'Bike', max: 1 },
] as const;

export const vehicleTitle = (v: string) => VEHICLES.find((x) => x.value === v)?.title ?? (v ? v[0] + v.slice(1).toLowerCase() : 'Car');

// Same rule as the iOS host flow: road distance ≈ 1.3 × straight line.
export function suggestedFare(km: number | null, vehicle: string, ac: boolean): number | null {
    if (km === null || !Number.isFinite(km)) return null;
    const road = km * 1.3;
    let perKm = ac ? 14 : 12;
    let minimum = 150;
    if (vehicle === 'AUTO') { perKm = 16; minimum = 60; }
    if (vehicle === 'BIKE') { perKm = 7; minimum = 40; }
    return Math.round(Math.max(minimum, road * perKm) / 10) * 10;
}

// MARK: - Route palette (identical to the iOS RoutePalette)

export const ROUTE_COLORS = [
    '#FFB800', '#3399FF', '#FF4D66', '#33C78C', '#9E66FF',
    '#FF8019', '#1ABFD9', '#F259BF', '#8CCC26', '#6673F2',
];

// MARK: - Filters

export type RideFilter = 'all' | 'soon' | 'today' | 'tomorrow' | 'cheap';
export const RIDE_FILTERS: { id: RideFilter; title: string }[] = [
    { id: 'all', title: 'All' },
    { id: 'soon', title: 'Leaving soon' },
    { id: 'today', title: 'Today' },
    { id: 'tomorrow', title: 'Tomorrow' },
    { id: 'cheap', title: 'Under ₹150' },
];

export type TimeWindow = 'any' | 'morning' | 'afternoon' | 'evening' | 'night';
export const TIME_WINDOWS: { id: TimeWindow; title: string; hint: string }[] = [
    { id: 'any', title: 'Any time', hint: 'All day' },
    { id: 'morning', title: 'Morning', hint: '5 AM – 12 PM' },
    { id: 'afternoon', title: 'Afternoon', hint: '12 – 5 PM' },
    { id: 'evening', title: 'Evening', hint: '5 – 9 PM' },
    { id: 'night', title: 'Night', hint: '9 PM – 5 AM' },
];

export function inWindow(d: Date, w: TimeWindow): boolean {
    if (w === 'any') return true;
    let h = d.getHours();
    if (w === 'night' && h < 5) h += 24;
    const ranges: Record<Exclude<TimeWindow, 'any'>, [number, number]> = {
        morning: [5, 11], afternoon: [12, 16], evening: [17, 20], night: [21, 28],
    };
    const [a, b] = ranges[w];
    return h >= a && h <= b;
}

// MARK: - Avatars (same catalog and default-pick hash as iOS)

export const AVATAR_PREFIX = 'yt:';

const pad = (n: number) => String(n).padStart(2, '0');
export const AVATAR_COLLECTIONS = [
    { id: 'people', title: 'People', assets: Array.from({ length: 13 }, (_, i) => `AvPeople${pad(i + 1)}`) },
    { id: 'characters', title: 'Characters', assets: Array.from({ length: 23 }, (_, i) => `AvCharacters${pad(i + 1)}`) },
    { id: 'liquid', title: 'Liquid', assets: Array.from({ length: 10 }, (_, i) => `AvLiquid${pad(i + 1)}`) },
    { id: 'host', title: 'Host', assets: Array.from({ length: 18 }, (_, i) => `AvHost${pad(i + 1)}`) },
    { id: 'legend', title: 'Legend', assets: Array.from({ length: 12 }, (_, i) => `AvLegend${pad(i + 1)}`) },
    { id: 'signature', title: 'Signature', assets: Array.from({ length: 10 }, (_, i) => `Avatar${i + 1}`) },
] as const;

export const RIDES_NEEDED: Record<string, number> = { liquid: 3, legend: 10 };
const KNOWN_AVATARS = new Set<string>(AVATAR_COLLECTIONS.flatMap((c) => c.assets as readonly string[]));
const STARTER_POOL: string[] = AVATAR_COLLECTIONS.filter((c) => c.id === 'people' || c.id === 'characters').flatMap((c) => [...c.assets]);

export function avatarAssetForSeed(seed?: string | null): string | null {
    if (!seed || !seed.startsWith(AVATAR_PREFIX)) return null;
    const name = seed.slice(AVATAR_PREFIX.length);
    return KNOWN_AVATARS.has(name) ? name : null;
}

// FNV-1a 64-bit, as in AvatarCatalog.defaultAsset, so every user gets the
// same default avatar on the web as on the phone.
export function defaultAvatarAsset(key?: string | null): string | null {
    if (!key) return null;
    let hash = BigInt('1469598103934665603');
    const prime = BigInt('1099511628211');
    const mask = (BigInt(1) << BigInt(64)) - BigInt(1);
    for (const byte of new TextEncoder().encode(key)) {
        hash = ((hash ^ BigInt(byte)) * prime) & mask;
    }
    return STARTER_POOL[Number(hash % BigInt(STARTER_POOL.length))];
}

export function avatarSrc(seed?: string | null, name?: string | null): string | null {
    const asset = avatarAssetForSeed(seed) ?? defaultAvatarAsset(seed || name || null);
    return asset ? `/avatars/${asset}.png` : null;
}

export function initials(name?: string | null) {
    const parts = (name || '?').trim().split(/\s+/);
    return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

// MARK: - Local preferences (per browser)

function readJSON<T>(key: string, fallback: T): T {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
}
function writeJSON(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        /* storage unavailable */
    }
}

export type BlockedUser = { id: string; name: string };
export const getBlocked = () => readJSON<BlockedUser[]>('yt-blocked', []);
export function setBlocked(list: BlockedUser[]) {
    writeJSON('yt-blocked', list);
    window.dispatchEvent(new Event('yt-blocked-change'));
}
export const blockUser = (u: BlockedUser) => setBlocked([...getBlocked().filter((b) => b.id !== u.id), u]);
export const unblockUser = (id: string) => setBlocked(getBlocked().filter((b) => b.id !== id));

export type HostPrefs = { vehicle?: string; seats?: number; ac?: boolean; phone?: string; model?: string; plate?: string; genderPref?: string };
export const getHostPrefs = () => readJSON<HostPrefs>('yt-host-prefs', {});
export const setHostPrefs = (p: HostPrefs) => writeJSON('yt-host-prefs', p);

export const REPORT_REASONS = [
    { id: 'UNSAFE_BEHAVIOUR', title: 'Unsafe behaviour' },
    { id: 'HARASSMENT', title: 'Harassment' },
    { id: 'NO_SHOW', title: "Didn't show up" },
    { id: 'PAYMENT_ISSUE', title: 'Payment issue' },
    { id: 'FAKE_PROFILE', title: 'Fake profile' },
    { id: 'FAKE_GENDER', title: 'Wrong gender on profile' },
    { id: 'SPAM', title: 'Spam' },
    { id: 'OTHER', title: 'Something else' },
];
