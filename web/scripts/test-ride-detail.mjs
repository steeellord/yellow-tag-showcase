// Detail-route mapping for legacy rows: GET /api/rides/[id] must serve a
// ride whose values still live in the legacy columns (totalSeats /
// filledSeats / totalCost) with the new columns at 0/null, without
// throwing — and a request row shaped like the live table, which has no
// timerActivatedAt column. Run: node scripts/test-ride-detail.mjs
// Transpiles the TypeScript sources in-memory with the project's own
// typescript package (tsc emit is blocked on this VM). The Prisma client
// is stubbed: these tests never touch a database.
//
// The route fetches the ride first and the requests separately, so a
// requests failure degrades to requests: [] + requestsUnavailable instead
// of a 500. These tests cover the mapping half of that contract (legacy
// overlay + pricing + request rows passing through untouched) plus static
// guards that the split fetch and the dropped schema field stay in place.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require(join(root, 'node_modules', 'typescript'));

const cache = new Map();

// Legacy rows the stubbed raw query returns, keyed by ride id. Only r1
// has one: a pre-restore row whose real values live in the old columns.
const LEGACY_ROWS = new Map([
    ['r1', { id: 'r1', totalSeats: 3, filledSeats: 1, totalCost: 150 }],
]);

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
                    $queryRaw: async () => [...LEGACY_ROWS.values()],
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

const { withLegacyFallback } = loadModule('lib/ride-legacy.ts');
const { attachRidePricing } = loadModule('lib/cost.ts');

let passed = 0;
let failed = 0;
function check(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a === e) {
        passed++;
    } else {
        failed++;
        console.error(`FAIL: ${name}\n  expected: ${e}\n  actual:   ${a}`);
    }
}

// The exact mapping the detail route applies after its split fetch:
// overlay legacy columns, then attach the computed split pricing.
async function mapDetailRide(ride) {
    const [fixed] = await withLegacyFallback([ride]);
    return attachRidePricing(fixed ?? ride);
}

const host = { id: 'h1', name: 'Host', trustScore: 100, avatarSeed: 'seed-1' };
// A request row exactly as the live table holds it: no timerActivatedAt.
const legacyRequest = {
    id: 'q1',
    status: 'PENDING',
    seats: 1,
    otp: null,
    isBoarded: false,
    requester: { id: 'u2', name: 'Rider', uniqueId: 'U2', avatarSeed: 'seed-2' },
};

// --- Legacy detail row: new columns 0/null, values in legacy columns ---
{
    const ride = {
        id: 'r1',
        seats: 0,
        seatsTaken: 0,
        price: null,
        totalTripCost: null,
        host,
        requests: [legacyRequest],
    };
    const mapped = await mapDetailRide(ride);
    check('legacy row: seats overlaid from totalSeats', mapped.seats, 3);
    check('legacy row: seatsTaken overlaid from filledSeats', mapped.seatsTaken, 1);
    check('legacy row: totalTripCost overlaid from totalCost', mapped.totalTripCost, 150);
    check('legacy row: pricing total', mapped.pricing.totalTripCost, 150);
    check('legacy row: pricing memberCount (host + 1 taken)', mapped.pricing.memberCount, 2);
    check('legacy row: viewer price 150 / (2 + 1)', mapped.pricing.viewerPrice, 50);
    check('legacy row: member price 150 / 2', mapped.pricing.memberPrice, 75);
    check('legacy row: request rows pass through untouched', mapped.requests, [legacyRequest]);
    check('legacy row: request row has no timerActivatedAt', 'timerActivatedAt' in mapped.requests[0], false);
}

// --- Current row: new columns populated, no legacy row to overlay ---
{
    const ride = {
        id: 'r2',
        seats: 3,
        seatsTaken: 1,
        price: 75,
        totalTripCost: 150,
        host,
        requests: [legacyRequest],
    };
    const mapped = await mapDetailRide(ride);
    check('current row: seats untouched', mapped.seats, 3);
    check('current row: seatsTaken untouched', mapped.seatsTaken, 1);
    check('current row: pricing viewer 50', mapped.pricing.viewerPrice, 50);
    check('current row: pricing member 75', mapped.pricing.memberPrice, 75);
    check('current row: request rows pass through', mapped.requests.length, 1);
}

// --- Requests-failure fallback shape: ride served with requests: [] ---
{
    const ride = {
        id: 'r2',
        seats: 3,
        seatsTaken: 1,
        price: 75,
        totalTripCost: 150,
        host,
        requests: [],
    };
    const mapped = await mapDetailRide(ride);
    check('requests fallback: ride still maps with empty requests', mapped.requests, []);
    check('requests fallback: pricing still computed', mapped.pricing.viewerPrice, 50);
}

// --- Static regression guards ---
{
    const schema = readFileSync(join(root, 'prisma', 'schema.prisma'), 'utf8');
    check('schema: timerActivatedAt field is gone', schema.includes('timerActivatedAt'), false);

    const detailSrc = readFileSync(join(root, 'app', 'api', 'rides', '[id]', 'route.ts'), 'utf8');
    check('detail route: requests fetched separately', detailSrc.includes('prisma.rideRequest.findMany'), true);
    check('detail route: requestsUnavailable flag returned', detailSrc.includes('requestsUnavailable'), true);
    const findUniqueBlock = detailSrc.slice(detailSrc.indexOf('prisma.rideOffer.findUnique'));
    check(
        'detail route: ride query no longer includes requests',
        findUniqueBlock.slice(0, findUniqueBlock.indexOf('});')).includes('requests'),
        false,
    );

    const adminSrc = readFileSync(join(root, 'app', 'api', 'admin', 'rides', 'route.ts'), 'utf8');
    check('admin route: counts fetched separately', adminSrc.includes('prisma.rideRequest.groupBy'), true);
    check('admin route: requestsUnavailable flag returned', adminSrc.includes('requestsUnavailable'), true);
    check('admin route: no _count requests join', adminSrc.includes('_count: { select: { requests'), false);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
