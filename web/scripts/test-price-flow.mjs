// End-to-end price checks: create payload -> server recompute -> legacy
// read fallback -> card label. Run: node scripts/test-price-flow.mjs
// Transpiles the TypeScript sources in-memory with the project's own
// typescript package (tsc emit is blocked on this VM). The Prisma client
// is stubbed: these tests never touch a database.
//
// Dynamic split pricing: the total is split across everyone in the ride,
// including the host. members = 1 + seatsTaken; viewer price =
// total / (members + 1); member price = total / members. Rounded to the
// nearest rupee (10000 / 3 = 3333). A ride with no total set shows
// "Price not set", never "Free" or ₹0.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require(join(root, 'node_modules', 'typescript'));

const cache = new Map();

function loadModule(relPath) {
    if (cache.has(relPath)) return cache.get(relPath);
    const src = readFileSync(join(root, relPath), 'utf8');
    const { outputText } = ts.transpileModule(src, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2020,
            esModuleInterop: true,
        },
    });
    const moduleObj = { exports: {} };
    const localRequire = (id) => {
        if (id === '@prisma/client') {
            return { Prisma: { sql: () => ({}), join: (arr) => arr } };
        }
        if (id === '@/lib/prisma') {
            return {
                __esModule: true,
                default: {
                    $queryRaw: async () => {
                        throw new Error('no database in unit tests');
                    },
                },
            };
        }
        if (id.startsWith('@/lib/')) {
            return loadModule(`lib/${id.slice(6)}.ts`);
        }
        return require(id);
    };
    new Function('module', 'exports', 'require', outputText)(moduleObj, moduleObj.exports, localRequire);
    cache.set(relPath, moduleObj.exports);
    return moduleObj.exports;
}

const {
    calculatePerPersonCost,
    getRidePriceLabel,
    getPriceForViewer,
    getPriceForMember,
    getRidePricing,
} = loadModule('lib/cost.ts');
const { parseRideInput } = loadModule('lib/ride-validation.ts');
const { applyLegacyFallback } = loadModule('lib/ride-legacy.ts');

let failed = 0;
let passed = 0;
function check(label, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (ok) {
        passed += 1;
        console.log(`ok: ${label}`);
    } else {
        failed += 1;
        console.error(`FAIL: ${label} — got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
    }
}

const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
const baseBody = {
    origin: 'VIT University',
    destination: 'Chennai Airport',
    departureTime: future,
    seats: 3,
    totalTripCost: 350,
    vehicleType: 'CAR',
    originLat: 12.9692,
    originLng: 79.1559,
    destLat: 12.9941,
    destLng: 80.1709,
};

// --- Server-side validation: total is kept, a client-supplied price is
// never trusted. The stored per-person price is the viewer price at
// creation (host only, so total / 2), computed by the route from the same
// helper — parseRideInput itself still carries the old total / seats
// figure, which the route overrides before writing. ---
{
    const parsed = parseRideInput({ ...baseBody, price: 999 });
    check('client price 999 ignored as the stored price', parsed.ok && parsed.value.price !== 999, true);
    check('server keeps totalTripCost 350', parsed.ok && parsed.value.totalTripCost, 350);
    check(
        'route stores viewer price at creation: 350/2 = 175',
        parsed.ok && getPriceForViewer({ seats: 3, seatsTaken: 0, totalTripCost: parsed.value.totalTripCost }),
        175,
    );
}
{
    const parsed = parseRideInput({ ...baseBody, totalTripCost: '350' });
    check('string totalTripCost "350" still validates', parsed.ok, true);
}
{
    const parsed = parseRideInput({ ...baseBody, totalTripCost: 0 });
    check('total 0 validates, price not set (viewer null)', parsed.ok && getPriceForViewer({ seats: 3, seatsTaken: 0, totalTripCost: 0 }), null);
}
{
    const parsed = parseRideInput({ ...baseBody, totalTripCost: Number.NaN });
    check('NaN totalTripCost rejected', parsed.ok, false);
}
{
    const parsed = parseRideInput({ ...baseBody, seats: 0 });
    check('0 seats rejected', parsed.ok, false);
}
{
    const { totalTripCost, ...noTotal } = baseBody;
    const parsed = parseRideInput(noTotal);
    check('missing totalTripCost validates as unset, not free', parsed.ok && getPriceForViewer({ seats: 3, seatsTaken: 0, totalTripCost: parsed.value.totalTripCost }), null);
}
{
    const parsed = parseRideInput({ ...baseBody, departureTime: new Date(Date.now() - 1000).toISOString() });
    check('past departure rejected', parsed.ok, false);
}

// --- Join / leave moves the split: seatsTaken is the only thing that
// changes, and the viewer price follows it on every read. ---
{
    const total = 10000;
    const viewer = (taken) => getPriceForViewer({ seats: 3, seatsTaken: taken, totalTripCost: total });
    const member = (taken) => getPriceForMember({ seats: 3, seatsTaken: taken, totalTripCost: total });
    check('join flow: 0 taken -> viewer 5000', viewer(0), 5000);
    check('join flow: 1 taken -> viewer 3333', viewer(1), 3333);
    check('join flow: 2 taken -> viewer 2500', viewer(2), 2500);
    check('join flow: 1 taken -> member 5000', member(1), 5000);
    check('leave flow: taken 1 -> 0, viewer back to 5000', viewer(0), 5000);
    check('leave flow: taken 2 -> 1, viewer back to 3333', viewer(1), 3333);
    check('pricing summary follows seatsTaken', getRidePricing({ seats: 3, seatsTaken: 1, totalTripCost: total }), {
        totalTripCost: 10000,
        memberCount: 2,
        viewerPrice: 3333,
        memberPrice: 5000,
    });
}

// --- Legacy read fallback: pre-restore rows (new columns 0/null) ---
{
    const ride = { id: 'r1', seats: 0, seatsTaken: 0, price: null, totalTripCost: null };
    const legacy = { id: 'r1', totalSeats: 3, filledSeats: 1, totalCost: 350 };
    const fixed = applyLegacyFallback(ride, legacy);
    check('legacy row: seats from totalSeats', fixed.seats, 3);
    check('legacy row: seatsTaken from filledSeats', fixed.seatsTaken, 1);
    check('legacy row: totalTripCost from totalCost', fixed.totalTripCost, 350);
    check('legacy row: viewer price 350/(1+1+1) = 117', fixed.price, 117);
}
{
    const ride = { id: 'r2', seats: 3, seatsTaken: 1, price: 117, totalTripCost: 350 };
    const legacy = { id: 'r2', totalSeats: 3, filledSeats: 1, totalCost: 350 };
    check('current row untouched by fallback', applyLegacyFallback(ride, legacy), ride);
}
{
    const ride = { id: 'r3', seats: 3, seatsTaken: 0, price: null, totalTripCost: null };
    const legacy = { id: 'r3', totalSeats: null, filledSeats: null, totalCost: 300 };
    const fixed = applyLegacyFallback(ride, legacy);
    check('partial legacy: totalTripCost filled from totalCost', fixed.totalTripCost, 300);
    check('partial legacy: viewer price 300/2 = 150', fixed.price, 150);
    check('partial legacy: seats kept', fixed.seats, 3);
}
{
    // The verification case: new column is 0, the real total lives in totalCost.
    const ride = { id: 'r4', seats: 3, seatsTaken: 0, price: null, totalTripCost: 0 };
    const legacy = { id: 'r4', totalSeats: 3, filledSeats: 0, totalCost: 150 };
    const fixed = applyLegacyFallback(ride, legacy);
    check('legacy total 150 used when totalTripCost is 0', fixed.totalTripCost, 150);
    check('legacy total 150: viewer price 150/2 = 75', fixed.price, 75);
}
{
    const ride = { id: 'r5', seats: 0, seatsTaken: 0, price: null, totalTripCost: null };
    check('no legacy row: ride unchanged', applyLegacyFallback(ride, null), ride);
}
{
    const ride = { id: 'r6', seats: 0, seatsTaken: 0, price: null, totalTripCost: null };
    const legacy = { id: 'r6', totalSeats: 0, filledSeats: 0, totalCost: 0 };
    check('legacy row with zero values: price stays null, never 0', applyLegacyFallback(ride, legacy).price, null);
}

// --- Card label: a zero is never displayed as a price ---
check('label: viewer 350/0 taken -> ₹175', getRidePriceLabel({ seats: 3, seatsTaken: 0, totalTripCost: 350, price: 175 }), '₹175');
check('label: viewer 100/1 taken -> ₹33', getRidePriceLabel({ seats: 3, seatsTaken: 1, totalTripCost: 100, price: null }), '₹33');
check('label: total present but 0 seats -> viewer price still applies', getRidePriceLabel({ seats: 0, seatsTaken: 0, totalTripCost: 350, price: null }), '₹175');
check('label: total 0 -> "Price not set", never "Free"', getRidePriceLabel({ seats: 3, seatsTaken: 0, totalTripCost: 0, price: null }), 'Price not set');
check('label: nothing stored -> "Price not set"', getRidePriceLabel({ seats: 3, seatsTaken: 0, totalTripCost: null, price: null }), 'Price not set');
check('label: stale stored price ignored when total is set', getRidePriceLabel({ seats: 3, seatsTaken: 0, totalTripCost: 350, price: 999 }), '₹175');
check('label: member view 350/1 taken -> ₹175', getRidePriceLabel({ seats: 3, seatsTaken: 1, totalTripCost: 350, price: null }, true), '₹175');
check('cost helper still: 350/3 = 117', calculatePerPersonCost(350, 3), 117);

if (failed > 0) {
    console.error(`${failed} case(s) failed, ${passed} passed`);
    process.exit(1);
}
console.log(`All price-flow checks passed (${passed} cases).`);
