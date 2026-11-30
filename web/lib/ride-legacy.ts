import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { getPriceForViewer } from '@/lib/cost';

// Read-time fallback for rows created before the ride-system restore,
// whose values still live in the legacy columns totalSeats, filledSeats
// and totalCost while the new columns default to 0/null. The backfill
// migration is a separate step; until it runs, rides are repaired on read
// so they display their real price and seat counts instead of
// "Price not set" and "FULL". Rows written by the current code already carry the new columns
// and pass through untouched. On a fresh database the legacy columns do
// not exist, the raw query fails, and the fallback silently no-ops.

export interface LegacyRideColumns {
    id: string;
    totalSeats: number | null;
    filledSeats: number | null;
    totalCost: number | null;
}

export interface RidePriceFields {
    id: string;
    seats: number;
    seatsTaken: number;
    price?: number | null;
    totalTripCost?: number | null;
}

// Pure overlay: fill empty new-column values from the matching legacy row.
// "Empty" means 0/null/undefined for seats and seatsTaken, 0/null/undefined
// for the money fields. The stored per-person price is always recomputed
// from the (possibly legacy) total and the live member count, because under
// dynamic split pricing a stored price goes stale the moment someone joins
// or leaves — the viewer price is total / (members + 1), never total / seats.
export function applyLegacyFallback<T extends RidePriceFields>(
    ride: T,
    legacy: LegacyRideColumns | null | undefined,
): T {
    if (!legacy) return ride;

    const seats = ride.seats && ride.seats > 0
        ? ride.seats
        : (legacy.totalSeats && legacy.totalSeats > 0 ? legacy.totalSeats : ride.seats);
    const seatsTaken = ride.seatsTaken && ride.seatsTaken > 0
        ? ride.seatsTaken
        : (legacy.filledSeats && legacy.filledSeats > 0 ? legacy.filledSeats : ride.seatsTaken);
    const totalTripCost = ride.totalTripCost && ride.totalTripCost > 0
        ? ride.totalTripCost
        : (legacy.totalCost && legacy.totalCost > 0 ? legacy.totalCost : ride.totalTripCost ?? null);
    const price = totalTripCost && totalTripCost > 0
        ? getPriceForViewer({ seats, seatsTaken, totalTripCost })
        : null;

    if (seats === ride.seats && seatsTaken === ride.seatsTaken
        && totalTripCost === ride.totalTripCost && price === ride.price) {
        return ride;
    }
    return { ...ride, seats, seatsTaken, totalTripCost, price };
}

// One raw query for a batch of ride ids. Returns an empty map when the
// legacy columns are absent (fresh database) or the query fails for any
// other reason — the caller then serves the rows as stored.
export async function fetchLegacyRideColumns(
    ids: string[],
): Promise<Map<string, LegacyRideColumns>> {
    const empty = new Map<string, LegacyRideColumns>();
    const uniqueIds = [...new Set(ids.filter(Boolean))];
    if (uniqueIds.length === 0) return empty;
    try {
        const rows = await prisma.$queryRaw<LegacyRideColumns[]>(Prisma.sql`
            SELECT "id", "totalSeats", "filledSeats", "totalCost"
            FROM "RideOffer"
            WHERE "id" IN (${Prisma.join(uniqueIds)})
        `);
        const byId = new Map<string, LegacyRideColumns>();
        for (const row of rows) byId.set(row.id, row);
        return byId;
    } catch {
        return empty;
    }
}

// Fetch the legacy columns for a list of rides and overlay them in place.
export async function withLegacyFallback<T extends RidePriceFields>(
    rides: T[],
): Promise<T[]> {
    if (rides.length === 0) return rides;
    const legacyById = await fetchLegacyRideColumns(rides.map((r) => r.id));
    if (legacyById.size === 0) return rides;
    return rides.map((ride) => applyLegacyFallback(ride, legacyById.get(ride.id)));
}

// Effective seat capacity for a WRITE guard (join). Unlike the read
// overlay above, this must count legacy passengers even after new joins
// have started landing in the new column: a pure legacy row (new seats
// still 0 — the current code always writes seats >= 1, so seats 0 means
// the row predates the restore) holds its pre-restore passengers in
// filledSeats and its post-restore joins in seatsTaken, so the true
// taken count is the sum of both. A row with new seats written owns its
// counts outright and the legacy columns are ignored. Returns the
// capacity to guard against plus the part of it already held in the
// legacy columns, so the caller can translate the guard onto the stored
// seatsTaken column (stored = taken - legacyHeld).
export function getEffectiveRideCapacity(
    ride: RidePriceFields,
    legacy: LegacyRideColumns | null | undefined,
): { seats: number; seatsTaken: number; legacyHeld: number } {
    if (ride.seats && ride.seats > 0) {
        return { seats: ride.seats, seatsTaken: ride.seatsTaken, legacyHeld: 0 };
    }
    const legacyHeld = legacy?.filledSeats && legacy.filledSeats > 0 ? legacy.filledSeats : 0;
    const seats = legacy?.totalSeats && legacy.totalSeats > 0 ? legacy.totalSeats : ride.seats;
    return { seats, seatsTaken: ride.seatsTaken + legacyHeld, legacyHeld };
}
