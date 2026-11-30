// Dynamic split pricing: the host enters the TOTAL trip cost, and it is
// split equally across everyone in the ride, including the host.
//
//   members = 1 (host) + seatsTaken (passengers holding a seat)
//   member price = total / members
//   viewer price = total / (members + 1) — a viewer who joins becomes one
//   more member, so this is what they would pay after joining.
//
// The split moves as people join or leave: more members, less each; when
// someone leaves, the price goes back up. The per-person price is never
// stored as a fixed fact — it is recomputed from the total and the live
// member count every time a ride is read, so a stored figure can never go
// stale as the split changes.
//
// Rounding: a split is rounded to the nearest rupee (Math.round), so
// 10000 / 3 = 3333. The rounded shares can add up to a few rupees above or
// below the total; the host settles that small difference with passengers.
// A ride with no total cost set never shows "Free" or ₹0 — it shows
// "Price not set".

export interface RidePriceInput {
    seats: number;
    seatsTaken?: number | null;
    price?: number | null;
    totalTripCost?: number | null;
}

// The ride's total trip cost, or null when it is missing, zero, or not a
// usable number. Zero is not a price — it means the host never set a cost.
export function getTotalTripCost(ride: RidePriceInput): number | null {
    const total = ride.totalTripCost;
    if (typeof total !== 'number' || !Number.isFinite(total) || total <= 0) return null;
    return total;
}

// Everyone in the ride: the host plus each passenger holding a seat.
export function getMemberCount(ride: RidePriceInput): number {
    const taken = typeof ride.seatsTaken === 'number' && Number.isFinite(ride.seatsTaken)
        ? Math.max(0, Math.floor(ride.seatsTaken))
        : 0;
    return 1 + taken;
}

// Split a total across a number of people, rounded to the nearest rupee.
// Returns 0 when there is nothing to split or nobody to split it between.
export function calculatePerPersonCost(totalCost: number, people: number): number {
    if (!Number.isFinite(totalCost) || !Number.isFinite(people)) return 0;
    if (totalCost <= 0 || people <= 0) return 0;
    return Math.round(totalCost / people);
}

// What a person viewing the ride would pay if they joined: the total split
// across the current members plus themselves. Null when no total is set.
export function getPriceForViewer(ride: RidePriceInput): number | null {
    const total = getTotalTripCost(ride);
    if (total === null) return null;
    return calculatePerPersonCost(total, getMemberCount(ride) + 1);
}

// What a member of the ride (host or joined passenger) pays: the total
// split across the current members. Null when no total is set.
export function getPriceForMember(ride: RidePriceInput): number | null {
    const total = getTotalTripCost(ride);
    if (total === null) return null;
    return calculatePerPersonCost(total, getMemberCount(ride));
}

export function formatRupees(amount: number): string {
    return `₹${amount.toLocaleString('en-IN')}`;
}

// Single display rule for a ride's per-person price, shared by every card
// and list so a ride never shows one price here and another there.
// Pass asMember when the viewer is already in the ride (host or joined
// passenger); everyone else sees the join price. A ride with no total set
// shows "Price not set" — never "Free", never ₹0.
export function getRidePriceLabel(ride: RidePriceInput, asMember = false): string {
    const perPerson = asMember ? getPriceForMember(ride) : getPriceForViewer(ride);
    if (perPerson !== null && perPerson > 0) return formatRupees(perPerson);
    return 'Price not set';
}

// The one unambiguous price line, used under every ride price: per-person
// price AND total AND how many people split it, all labelled, in one line —
// e.g. "₹75 per person · ₹150 total, split between 2". The old wording
// ("₹75 each · split between 2") sat next to a big "₹75 / per person" and
// read as two different prices. Never show "Free" or ₹0 — null when no
// total is set. When the split is just the host so far, the total is still
// shown so the viewer knows what joining would cost them.
export function getSplitNote(ride: RidePriceInput, asMember = false): string | null {
    const total = getTotalTripCost(ride);
    const perPerson = asMember ? getPriceForMember(ride) : getPriceForViewer(ride);
    if (total === null || perPerson === null || perPerson <= 0) return null;
    const splitBetween = getMemberCount(ride) + (asMember ? 0 : 1);
    if (splitBetween <= 1) return `${formatRupees(perPerson)} per person · ${formatRupees(total)} total — just you so far`;
    return `${formatRupees(perPerson)} per person · ${formatRupees(total)} total, split between ${splitBetween}`;
}

export interface RidePricing {
    totalTripCost: number | null;
    memberCount: number;
    viewerPrice: number | null;
    memberPrice: number | null;
}

// The full pricing picture for a ride, for API responses: the total, the
// live member count, and both per-person prices, so clients display the
// server's numbers instead of recomputing the split themselves.
export function getRidePricing(ride: RidePriceInput): RidePricing {
    return {
        totalTripCost: getTotalTripCost(ride),
        memberCount: getMemberCount(ride),
        viewerPrice: getPriceForViewer(ride),
        memberPrice: getPriceForMember(ride),
    };
}

// Attach the computed pricing to a ride object for a JSON response.
export function attachRidePricing<T extends RidePriceInput>(ride: T): T & { pricing: RidePricing } {
    return { ...ride, pricing: getRidePricing(ride) };
}
