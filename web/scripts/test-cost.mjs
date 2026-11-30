// Unit checks for lib/cost.ts (dynamic split pricing). Run: node scripts/test-cost.mjs
// Transpiles the TypeScript source in-memory with the project's own
// typescript package (tsc emit is blocked on this VM) and asserts the
// pricing rule: the total trip cost is split equally across everyone in
// the ride, including the host.
//
//   members = 1 (host) + seatsTaken
//   member price = total / members
//   viewer price = total / (members + 1)
// Rounding: nearest rupee (Math.round), so 10000 / 3 = 3333.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require(join(root, 'node_modules', 'typescript'));

const src = readFileSync(join(root, 'lib', 'cost.ts'), 'utf8');
const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const moduleObj = { exports: {} };
new Function('module', 'exports', outputText)(moduleObj, moduleObj.exports);
const {
    calculatePerPersonCost,
    getTotalTripCost,
    getMemberCount,
    getPriceForViewer,
    getPriceForMember,
    getRidePriceLabel,
    getSplitNote,
    getRidePricing,
} = moduleObj.exports;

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

const ride10000 = (seatsTaken) => ({ seats: 3, seatsTaken, totalTripCost: 10000 });

// --- The headline cases: ₹10000 total ---
check('viewer, 0 taken: 10000/2 = 5000', getPriceForViewer(ride10000(0)), 5000);
check('viewer, 1 taken: 10000/3 = 3333 (nearest rupee)', getPriceForViewer(ride10000(1)), 3333);
check('viewer, 2 taken: 10000/4 = 2500', getPriceForViewer(ride10000(2)), 2500);
check('member, 0 taken: 10000/1 = 10000', getPriceForMember(ride10000(0)), 10000);
check('member, 1 taken: 10000/2 = 5000', getPriceForMember(ride10000(1)), 5000);
check('member, 2 taken: 10000/3 = 3333', getPriceForMember(ride10000(2)), 3333);

// --- Leaving puts the price back up ---
check('leave (taken 1 -> 0): viewer back to 5000', getPriceForViewer(ride10000(0)), 5000);
check('leave (taken 2 -> 1): viewer back to 3333', getPriceForViewer(ride10000(1)), 3333);

// --- Member count and total ---
check('member count: 1 host + 0 taken = 1', getMemberCount(ride10000(0)), 1);
check('member count: 1 host + 2 taken = 3', getMemberCount(ride10000(2)), 3);
check('member count: missing seatsTaken = 1 (host only)', getMemberCount({ seats: 3, totalTripCost: 10000 }), 1);
check('member count: negative seatsTaken clamped to 1', getMemberCount({ seats: 3, seatsTaken: -2, totalTripCost: 10000 }), 1);
check('total: 10000', getTotalTripCost(ride10000(0)), 10000);
check('total: 0 is not a total (null)', getTotalTripCost({ seats: 3, seatsTaken: 0, totalTripCost: 0 }), null);
check('total: null stays null', getTotalTripCost({ seats: 3, seatsTaken: 0, totalTripCost: null }), null);

// --- Rounding: nearest rupee ---
check('split helper: 350/3 = 117', calculatePerPersonCost(350, 3), 117);
check('split helper: 100/3 = 33 (nearest, not ceil)', calculatePerPersonCost(100, 3), 33);
check('split helper: 10000/6 = 1667', calculatePerPersonCost(10000, 6), 1667);
check('split helper: 0 total = 0', calculatePerPersonCost(0, 3), 0);
check('split helper: 0 people = 0', calculatePerPersonCost(350, 0), 0);
check('split helper: NaN = 0', calculatePerPersonCost(Number.NaN, 3), 0);

// --- Labels: never "Free", never ₹0 ---
check('label: viewer 10000/0 taken -> ₹5,000', getRidePriceLabel(ride10000(0)), '₹5,000');
check('label: viewer 10000/1 taken -> ₹3,333', getRidePriceLabel(ride10000(1)), '₹3,333');
check('label: member 10000/1 taken -> ₹5,000', getRidePriceLabel(ride10000(1), true), '₹5,000');
check('label: total 0 -> "Price not set", never "Free"', getRidePriceLabel({ seats: 3, seatsTaken: 0, totalTripCost: 0 }), 'Price not set');
check('label: total missing -> "Price not set"', getRidePriceLabel({ seats: 3, seatsTaken: 0, totalTripCost: null }), 'Price not set');
check('label: no stale stored price shown when total is set', getRidePriceLabel({ seats: 3, seatsTaken: 0, totalTripCost: 10000, price: 999 }), '₹5,000');

// --- Split notes (fix round 4, defect #5: one unambiguous line — per-person AND total, both labelled) ---
check('note: viewer 10000/0 taken', getSplitNote(ride10000(0)), '₹5,000 per person · ₹10,000 total, split between 2');
check('note: viewer 10000/1 taken', getSplitNote(ride10000(1)), '₹3,333 per person · ₹10,000 total, split between 3');
check('note: member 10000/1 taken', getSplitNote(ride10000(1), true), '₹5,000 per person · ₹10,000 total, split between 2');
check('note: member, just the host', getSplitNote(ride10000(0), true), '₹10,000 per person · ₹10,000 total — just you so far');
check('note: no total -> null', getSplitNote({ seats: 3, seatsTaken: 0, totalTripCost: 0 }), null);

// --- Pricing summary for API responses ---
check('pricing summary: 10000/1 taken', getRidePricing(ride10000(1)), {
    totalTripCost: 10000,
    memberCount: 2,
    viewerPrice: 3333,
    memberPrice: 5000,
});
check('pricing summary: no total', getRidePricing({ seats: 3, seatsTaken: 0, totalTripCost: 0 }), {
    totalTripCost: null,
    memberCount: 1,
    viewerPrice: null,
    memberPrice: null,
});

if (failed > 0) {
    console.error(`${failed} case(s) failed, ${passed} passed`);
    process.exit(1);
}
console.log(`All cost checks passed (${passed} cases).`);
