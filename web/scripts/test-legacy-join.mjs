// Join-guard capacity for legacy rows: the join route must not read the
// new seats column alone, or a pure legacy row (seats 0, real capacity in
// totalSeats/filledSeats) always looks full. Run: node scripts/test-legacy-join.mjs
// Transpiles the TypeScript sources in-memory with the project's own
// typescript package (tsc emit is blocked on this VM). The Prisma client
// is stubbed: these tests never touch a database.
//
// The guard in app/api/rides/[id]/join/route.ts is:
//   stored seatsTaken <= capacity.seats - requestedSeats - capacity.legacyHeld
// where legacyHeld is the part of the taken count that lives in the legacy
// filledSeats column instead of the stored seatsTaken column. These tests
// check both the helper and that guard arithmetic, so a join is allowed
// exactly when the true taken count leaves a free seat.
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

const { getEffectiveRideCapacity } = loadModule('lib/ride-legacy.ts');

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

// The join guard, exactly as the route computes it: the stored seatsTaken
// column only admits the join when it is at or below this bound.
function guardAllows(ride, legacy, requestedSeats) {
    const capacity = getEffectiveRideCapacity(ride, legacy);
    const bound = capacity.seats - requestedSeats - capacity.legacyHeld;
    return { capacity, bound, allowed: ride.seatsTaken <= bound };
}

// --- Pure legacy row, no joins yet: capacity from totalSeats/filledSeats ---
{
    const ride = { id: 'r1', seats: 0, seatsTaken: 0, price: null, totalTripCost: null };
    const legacy = { id: 'r1', totalSeats: 3, filledSeats: 1, totalCost: 350 };
    const { capacity, bound, allowed } = guardAllows(ride, legacy, 1);
    check('legacy row: seats from totalSeats', capacity.seats, 3);
    check('legacy row: taken from filledSeats', capacity.seatsTaken, 1);
    check('legacy row: legacyHeld is the filled count', capacity.legacyHeld, 1);
    check('legacy row: 1 of 3 taken, 1-seat join allowed', allowed, true);
    check('legacy row: guard bound is 1', bound, 1);
}
{
    const ride = { id: 'r2', seats: 0, seatsTaken: 0, price: null, totalTripCost: null };
    const legacy = { id: 'r2', totalSeats: 3, filledSeats: 3, totalCost: 350 };
    check('legacy row full (3 of 3): join refused', guardAllows(ride, legacy, 1).allowed, false);
}
{
    const ride = { id: 'r3', seats: 0, seatsTaken: 0, price: null, totalTripCost: null };
    const legacy = { id: 'r3', totalSeats: 3, filledSeats: 2, totalCost: 350 };
    check('legacy row 2 of 3: 1-seat join allowed', guardAllows(ride, legacy, 1).allowed, true);
    check('legacy row 2 of 3: 2-seat join refused', guardAllows(ride, legacy, 2).allowed, false);
}

// --- Pure legacy row AFTER a post-restore join: stored and legacy counts add ---
{
    // One join already landed (stored seatsTaken 1) on top of 2 legacy
    // passengers: truly full at 3 of 3, even though each column alone
    // looks like there is room.
    const ride = { id: 'r4', seats: 0, seatsTaken: 1, price: null, totalTripCost: null };
    const legacy = { id: 'r4', totalSeats: 3, filledSeats: 2, totalCost: 350 };
    const { capacity, allowed } = guardAllows(ride, legacy, 1);
    check('legacy + 1 new join: true taken is 3, not 1', capacity.seatsTaken, 3);
    check('legacy + 1 new join: full, join refused', allowed, false);
}
{
    const ride = { id: 'r5', seats: 0, seatsTaken: 1, price: null, totalTripCost: null };
    const legacy = { id: 'r5', totalSeats: 3, filledSeats: 1, totalCost: 350 };
    const { capacity, allowed } = guardAllows(ride, legacy, 1);
    check('legacy + 1 new join: true taken is 2 of 3', capacity.seatsTaken, 2);
    check('legacy + 1 new join: one seat left, join allowed', allowed, true);
}

// --- Current rows: legacy columns ignored, stored counts rule ---
{
    const ride = { id: 'r6', seats: 3, seatsTaken: 1, price: 117, totalTripCost: 350 };
    const legacy = { id: 'r6', totalSeats: 3, filledSeats: 1, totalCost: 350 };
    const { capacity, allowed } = guardAllows(ride, legacy, 1);
    check('current row: capacity from new columns', capacity, { seats: 3, seatsTaken: 1, legacyHeld: 0 });
    check('current row: 1 of 3 taken, join allowed', allowed, true);
}
{
    const ride = { id: 'r7', seats: 3, seatsTaken: 3, price: 117, totalTripCost: 350 };
    const legacy = { id: 'r7', totalSeats: 3, filledSeats: 3, totalCost: 350 };
    check('current row full (3 of 3): join refused', guardAllows(ride, legacy, 1).allowed, false);
}

// --- No legacy data at all: fail closed, never invent capacity ---
{
    const ride = { id: 'r8', seats: 0, seatsTaken: 0, price: null, totalTripCost: null };
    const { capacity, allowed } = guardAllows(ride, null, 1);
    check('no legacy row: seats stay 0', capacity.seats, 0);
    check('no legacy row: join refused, not guessed open', allowed, false);
}
{
    const ride = { id: 'r9', seats: 0, seatsTaken: 0, price: null, totalTripCost: null };
    const legacy = { id: 'r9', totalSeats: 0, filledSeats: 0, totalCost: 0 };
    check('legacy row with zero values: join refused', guardAllows(ride, legacy, 1).allowed, false);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
