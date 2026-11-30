// Proximity checks for homepage location search, plus the geocode
// bias/ranking rules behind /api/geocode and MapSearch.
// Run offline: node scripts/test-geo.mjs
// Run live (hits Nominatim, ~1 req/sec): LIVE_GEOCODE=1 node scripts/test-geo.mjs
// Transpiles the TypeScript sources in-memory with the project's own
// typescript package (tsc emit is blocked on this VM).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require(join(root, 'node_modules', 'typescript'));

function loadModule(relPath) {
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
        throw new Error(`unexpected import ${id}`);
    };
    const fn = new Function('module', 'exports', 'require', outputText);
    fn(moduleObj, moduleObj.exports, localRequire);
    return moduleObj.exports;
}

const {
    haversineKm,
    isCampusLocalQuery,
    geocodeSearchParams,
    rankGeocodeResults,
    distanceKmToVit,
    VELLORE_VIEWBOX,
} = loadModule('lib/routing.ts');
const { POPULAR_LOCATIONS, matchPopularLocation } = loadModule('lib/constants.ts');

const VIT = { lat: 12.9692, lng: 79.1559 };
const KATPADI = { lat: 12.9683, lng: 79.1361 };
const CHENNAI_AIRPORT = { lat: 12.9941, lng: 80.1709 };

let passed = 0;
let total = 0;
function check(name, actual, expected) {
    total++;
    const ok = typeof expected === 'function' ? expected(actual) : actual === expected;
    if (ok) {
        passed++;
        console.log(`ok: ${name}`);
    } else {
        console.log(`FAIL: ${name} — got ${actual}, expected ${expected}`);
    }
}

const NEARBY_KM = 25;
const near = (ride, place) =>
    haversineKm(place.lat, place.lng, ride.originLat, ride.originLng) <= NEARBY_KM ||
    haversineKm(place.lat, place.lng, ride.destLat, ride.destLng) <= NEARBY_KM;

// Same point is zero distance.
check('same point is 0 km', haversineKm(VIT.lat, VIT.lng, VIT.lat, VIT.lng), 0);
// VIT to Katpadi station is a short hop, well inside the nearby radius.
check('VIT to Katpadi is under 5 km', haversineKm(VIT.lat, VIT.lng, KATPADI.lat, KATPADI.lng), (v) => v > 0 && v < 5);
// VIT to Chennai airport is far outside the nearby radius.
check('VIT to Chennai airport is over 100 km', haversineKm(VIT.lat, VIT.lng, CHENNAI_AIRPORT.lat, CHENNAI_AIRPORT.lng), (v) => v > 100);
// Distance is symmetric.
check(
    'distance is symmetric',
    haversineKm(VIT.lat, VIT.lng, KATPADI.lat, KATPADI.lng) === haversineKm(KATPADI.lat, KATPADI.lng, VIT.lat, VIT.lng),
    true
);
// A ride from VIT to Katpadi matches a search pinned at VIT.
check(
    'ride VIT->Katpadi matches a VIT search',
    near({ originLat: VIT.lat, originLng: VIT.lng, destLat: KATPADI.lat, destLng: KATPADI.lng }, VIT),
    true
);
// A ride from Chennai airport to the city does not match a VIT search.
check(
    'ride Chennai airport->city does not match a VIT search',
    near({ originLat: 12.9941, originLng: 80.1709, destLat: 13.0827, destLng: 80.2707 }, VIT),
    false
);
// A ride ending at VIT matches a VIT search even when it starts far away.
check(
    'ride Chennai->VIT matches a VIT search (destination end)',
    near({ originLat: 13.0827, originLng: 80.2707, destLat: VIT.lat, destLng: VIT.lng }, VIT),
    true
);

// --- Geocode bias: which queries are campus-local -----------------------
// Campus names get the bounded Vellore viewbox; far-away trip ends do not.
check('VIT is a campus-local query', isCampusLocalQuery('VIT'), true);
check('Katpadi Railway Station is campus-local', isCampusLocalQuery('Katpadi Railway Station'), true);
check('Vellore Fort is campus-local', isCampusLocalQuery('Vellore Fort'), true);
check('Chennai Airport is NOT campus-local', isCampusLocalQuery('Chennai Airport'), false);
check('Bangalore is NOT campus-local', isCampusLocalQuery('Bangalore'), false);
check('campus-local query gets bounded=true', geocodeSearchParams('VIT Main Gate').bounded, true);
check('non-local query gets bounded=false', geocodeSearchParams('Chennai Airport').bounded, false);
check('viewbox covers Vellore', VELLORE_VIEWBOX, '79.0,13.05,79.35,12.85');

// --- Canonical table: the names Nominatim gets wrong --------------------
// "VIT Main Gate" returns zero Nominatim results; "Katpadi Railway
// Station" returns a different station 15 km away. Both must resolve
// from the canonical table instead.
check('bare VIT resolves to VIT University, not a block', matchPopularLocation('VIT')?.id, 'vit-university');
check('VIT Main Gate resolves canonically', matchPopularLocation('VIT Main Gate')?.id, 'vit-main-gate');
check('Katpadi Railway Station resolves canonically', matchPopularLocation('Katpadi Railway Station')?.id, 'katpadi-railway-station');
check('Chennai Airport resolves canonically to MAA', matchPopularLocation('Chennai Airport')?.id, 'chennai-airport-maa');
check('bangalore resolves to the city, not the airport', matchPopularLocation('bangalore')?.id, 'bengaluru');
check('unknown place has no canonical match', matchPopularLocation('Somewhere Else Entirely'), null);

// --- Ranking: nearest to VIT first for campus-local queries -------------
// Regression case from the live API: "Katpadi Railway Station" used to
// return Ramapuram Railway Station (13.0981, 79.1794) as the only hit.
// Given both candidates, the real Katpadi Junction must come first.
const ramapuram = { lat: 13.098106, lng: 79.1794325, label: 'Ramapuram Railway Station' };
const katpadiJunction = { lat: 12.9683, lng: 79.1361, label: 'Katpadi Junction' };
check(
    'Katpadi ranking prefers the real station over Ramapuram',
    rankGeocodeResults('Katpadi Railway Station', [ramapuram, katpadiJunction])[0].label,
    'Katpadi Junction'
);
// Bare "VIT": the Pune VIT must not outrank the Vellore one.
const vitPune = { lat: 18.4637697, lng: 73.8682067, label: 'Vishwakarma Institute of Technology (VIT), Pune' };
const vitVellore = { lat: 12.9697498, lng: 79.1606601, label: 'Vellore Institute of Technology' };
check(
    'VIT ranking prefers Vellore over Pune',
    rankGeocodeResults('VIT', [vitPune, vitVellore])[0].label,
    'Vellore Institute of Technology'
);
// Non-local queries keep Nominatim's own order (importance), untouched.
const chennaiAirport = { lat: 12.993374, lng: 80.1725867, label: 'Chennai International Airport' };
const chennaiOther = { lat: 13.0827, lng: 80.2707, label: 'Chennai Central' };
check(
    'non-local ranking keeps Nominatim order',
    rankGeocodeResults('Chennai Airport', [chennaiAirport, chennaiOther])[0].label,
    'Chennai International Airport'
);

// --- Canonical coordinates: verified against Nominatim ------------------
// Each entry below is the coordinate Nominatim itself returns for the
// named feature (search or reverse, checked 10 Nov 2026). The check
// allows a small tolerance for building-sized features.
function canonical(id) {
    return POPULAR_LOCATIONS.find((p) => p.id === id);
}
function closeTo(id, lat, lng, maxKm) {
    const p = canonical(id);
    if (!p) return false;
    return haversineKm(p.lat, p.lng, lat, lng) <= maxKm;
}
check('Katpadi station is at Katpadi Junction', closeTo('katpadi-railway-station', 12.9683, 79.1361, 0.3), true);
check('Vellore Fort is at the fort feature', closeTo('vellore-fort', 12.9205, 79.1282, 0.3), true);
check('Chittoor Bus Stand is by Katpadi Junction', closeTo('chittoor-bus-stand', 12.9663, 79.1375, 0.3), true);
check('Bengaluru City station is at KSR', closeTo('bengaluru-city-sbc', 12.9768, 77.5713, 0.3), true);
check('Chennai airport is at MAA', closeTo('chennai-airport-maa', 12.9934, 80.1726, 0.5), true);
check('VIT University is on campus', distanceKmToVit(canonical('vit-university').lat, canonical('vit-university').lng), (v) => v < 1);
check('every canonical campus place is within 25 km of VIT', POPULAR_LOCATIONS.filter((p) => p.context.includes('VIT Vellore') || p.context === 'Vellore').every((p) => distanceKmToVit(p.lat, p.lng) <= 25), true);

// --- Live check: same strategy the /api/geocode route runs --------------
async function liveCheck() {
    const UA = { 'User-Agent': 'YellowTag/1.0 (campus ride sharing)' };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    async function nominatim(q, bounded) {
        const params = new URLSearchParams({
            q, format: 'json', limit: '8', countrycodes: 'in', viewbox: VELLORE_VIEWBOX,
        });
        if (bounded) params.set('bounded', '1');
        const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: UA });
        if (!res.ok) throw new Error(`Nominatim ${res.status}`);
        return res.json();
    }
    // Mirrors the route: canonical first, then bounded, then unbounded.
    async function resolve(q) {
        const canon = matchPopularLocation(q);
        if (canon) return { label: canon.label, lat: canon.lat, lng: canon.lng, source: 'popular' };
        const { bounded } = geocodeSearchParams(q);
        let rows = await nominatim(q, bounded);
        let source = bounded ? 'nominatim-bounded' : 'nominatim';
        if (rows.length === 0 && bounded) {
            rows = await nominatim(q, false);
            source = 'nominatim';
        }
        const ranked = rankGeocodeResults(q, rows.map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) })));
        const top = ranked[0];
        return top ? { ...top, source } : null;
    }
    const cases = [
        { q: 'VIT Main Gate', withinKmOfVit: 5 },
        { q: 'VIT University Vellore', withinKmOfVit: 5 },
        { q: 'Katpadi Railway Station', withinKmOfVit: 5 },
        { q: 'Vellore Town', withinKmOfVit: 15 },
        { q: 'Vellore Fort', withinKmOfVit: 15 },
        { q: 'VIT', withinKmOfVit: 5 },
        { q: 'Chennai Airport', near: { lat: 12.9941, lng: 80.1709, maxKm: 5 } },
        { q: 'Bangalore', near: { lat: 12.9716, lng: 77.5946, maxKm: 15 } },
    ];
    for (const c of cases) {
        const hit = await resolve(c.q);
        const label = hit ? `${hit.label.slice(0, 80)} (${hit.lat}, ${hit.lng}) [${hit.source}]` : 'NO RESULT';
        if (!hit) {
            check(`live: ${c.q} resolves`, null, 'a result');
        } else if (c.withinKmOfVit !== undefined) {
            check(`live: ${c.q} is within ${c.withinKmOfVit} km of VIT — ${label}`, distanceKmToVit(hit.lat, hit.lng), (v) => v <= c.withinKmOfVit);
        } else {
            check(`live: ${c.q} is near the real place — ${label}`, haversineKm(hit.lat, hit.lng, c.near.lat, c.near.lng), (v) => v <= c.near.maxKm);
        }
        await sleep(1100);
    }
}

if (process.env.LIVE_GEOCODE === '1') {
    await liveCheck();
}

console.log(passed === total ? `All geo checks passed (${total} cases).` : `${total - passed} of ${total} geo checks FAILED.`);
process.exit(passed === total ? 0 : 1);
