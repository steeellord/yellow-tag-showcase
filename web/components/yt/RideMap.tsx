'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type * as L from 'leaflet';

export type MapRide = {
    id: string;
    color: string;
    label?: string;
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
};

type LatLng = [number, number];

// Road geometry from the public OSRM router, cached per browser. If the
// router is slow or down, a soft curve stands in so the map never breaks.
const routeCache = new Map<string, LatLng[]>();
const inflight = new Map<string, Promise<LatLng[] | null>>();
let active = 0;
const queue: (() => void)[] = [];

function keyFor(r: MapRide) {
    return [r.originLat, r.originLng, r.destLat, r.destLng].map((n) => n.toFixed(4)).join(',');
}

function curve(r: MapRide): LatLng[] {
    const a: LatLng = [r.originLat, r.originLng];
    const b: LatLng = [r.destLat, r.destLng];
    const mid: LatLng = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.12, (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.12];
    const pts: LatLng[] = [];
    for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        pts.push([
            (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * mid[0] + t * t * b[0],
            (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * mid[1] + t * t * b[1],
        ]);
    }
    return pts;
}

function loadRoute(r: MapRide): Promise<LatLng[] | null> {
    const key = keyFor(r);
    const hit = routeCache.get(key);
    if (hit) return Promise.resolve(hit);
    try {
        const stored = sessionStorage.getItem('yt-route:' + key);
        if (stored) {
            const pts = JSON.parse(stored) as LatLng[];
            routeCache.set(key, pts);
            return Promise.resolve(pts);
        }
    } catch {
        /* ignore */
    }
    const existing = inflight.get(key);
    if (existing) return existing;
    const p = new Promise<LatLng[] | null>((resolve) => {
        const run = async () => {
            active++;
            try {
                const url = `https://router.project-osrm.org/route/v1/driving/${r.originLng},${r.originLat};${r.destLng},${r.destLat}?overview=simplified&geometries=geojson`;
                const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
                const data = await res.json();
                const coords: [number, number][] | undefined = data?.routes?.[0]?.geometry?.coordinates;
                if (coords && coords.length > 1) {
                    const pts = coords.map(([lng, lat]) => [lat, lng] as LatLng);
                    routeCache.set(key, pts);
                    try {
                        sessionStorage.setItem('yt-route:' + key, JSON.stringify(pts));
                    } catch {
                        /* full */
                    }
                    resolve(pts);
                } else resolve(null);
            } catch {
                resolve(null);
            } finally {
                active--;
                inflight.delete(key);
                queue.shift()?.();
            }
        };
        if (active < 3) run();
        else queue.push(run);
    });
    inflight.set(key, p);
    return p;
}

// Standard OpenStreetMap tiles (no key needed). Light mode softens them
// a little; dark mode inverts them with CSS (see globals.css).
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export default function RideMap({
    rides,
    activeId,
    hoverId,
    onSelect,
    padding = { left: 40, right: 40, top: 40, bottom: 40 },
    interactive = true,
    className = '',
    fitKey,
}: {
    rides: MapRide[];
    activeId?: string | null;
    hoverId?: string | null;
    onSelect?: (id: string) => void;
    padding?: { left: number; right: number; top: number; bottom: number };
    interactive?: boolean;
    className?: string;
    fitKey?: string;
}) {
    const el = useRef<HTMLDivElement>(null);
    const map = useRef<L.Map | null>(null);
    const lib = useRef<typeof L | null>(null);
    const tiles = useRef<L.TileLayer | null>(null);
    const layers = useRef(new Map<string, { line: L.Polyline; casing: L.Polyline; dash: L.Polyline; pill: L.Marker; dot: L.Marker; end: L.Marker; pts: LatLng[]; ride: MapRide }>());
    const ridesRef = useRef<MapRide[]>(rides);
    ridesRef.current = rides;
    const drawn = useRef(0);
    const pillState = useRef(new Map<string, boolean>());
    const pillLook = useRef(new Map<string, string>());
    const [ready, setReady] = useState(false);
    const [geomTick, setGeomTick] = useState(0);
    const onSelectRef = useRef(onSelect);
    onSelectRef.current = onSelect;

    // Create the map once.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            const leaflet = (await import('leaflet')).default;
            if (cancelled || !el.current || map.current) return;
            lib.current = leaflet;
            const m = leaflet.map(el.current, {
                zoomControl: false,
                attributionControl: true,
                center: [12.9692, 79.1559],
                zoom: 9,
                scrollWheelZoom: interactive,
                dragging: interactive,
                doubleClickZoom: interactive,
                keyboard: interactive,
                touchZoom: interactive,
                boxZoom: interactive,
            });
            if (interactive) leaflet.control.zoom({ position: 'bottomright' }).addTo(m);
            m.attributionControl.setPrefix(false);
            map.current = m;
            setReady(true);
        })();
        return () => {
            cancelled = true;
            map.current?.remove();
            map.current = null;
            layers.current.clear();
        };
    }, [interactive]);

    useEffect(() => {
        const leaflet = lib.current;
        const m = map.current;
        if (!ready || !leaflet || !m) return;
        tiles.current?.remove();
        tiles.current = leaflet
            .tileLayer(TILE_URL, {
                maxZoom: 19,
                className: 'yt-tiles',
                attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            })
            .addTo(m);
        tiles.current.bringToBack();
    }, [ready]);

    // Sync route layers with the ride list.
    useEffect(() => {
        const leaflet = lib.current;
        const m = map.current;
        if (!ready || !leaflet || !m) return;
        const want = new Set(rides.map((r) => r.id));
        for (const [id, l] of layers.current) {
            if (!want.has(id)) {
                l.line.remove();
                l.casing.remove();
                l.dash.remove();
                l.pill.remove();
                l.dot.remove();
                l.end.remove();
                layers.current.delete(id);
                pillState.current.delete(id);
                pillLook.current.delete(id);
            }
        }
        for (const r of rides) {
            const existing = layers.current.get(r.id);
            const cached = routeCache.get(keyFor(r));
            const pts = cached ?? existing?.pts ?? curve(r);
            if (existing) {
                existing.ride = r;
                existing.line.setStyle({ color: r.color });
                const look = `${r.label}|${r.color}`;
                if (pillLook.current.get(r.id) !== look) {
                    existing.pill.setIcon(pillIcon(leaflet, r, pillState.current.get(r.id) ?? false));
                    existing.dot.setIcon(dotIcon(leaflet, r));
                    existing.end.setIcon(endIcon(leaflet, r));
                    pillLook.current.set(r.id, look);
                }
                if (cached && existing.pts !== cached) existing.pts = cached;
                continue;
            }
            // Every route sits on a thin outline in the map's own colour, so
            // routes sharing a highway read as separate parallel lanes.
            const casing = leaflet.polyline(pts, { color: '#ffffff', weight: 8, opacity: 0.9, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(m);
            const line = leaflet.polyline(pts, { color: r.color, weight: 4.5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).addTo(m);
            line.on('click', () => onSelectRef.current?.(r.id));
            // The road "draws itself" in, staggered, the first time it appears.
            const order = drawn.current++;
            const path = line.getElement() as SVGPathElement | undefined;
            if (path && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                path.setAttribute('pathLength', '1');
                path.style.setProperty('--d', `${Math.min(order, 12) * 90}ms`);
                path.classList.add('yt-draw');
                window.setTimeout(() => {
                    path.classList.remove('yt-draw');
                    path.removeAttribute('pathLength');
                }, 1800 + Math.min(order, 12) * 90);
            }
            // Moving road dashes over the selected route, like the lanyard in the logo.
            const dash = leaflet.polyline(pts, { color: '#ffffff', weight: 2.5, opacity: 0, dashArray: '6 12', interactive: false, lineCap: 'round', className: 'yt-dash' }).addTo(m);
            pillLook.current.set(r.id, `${r.label}|${r.color}`);
            const dot = leaflet.marker([r.originLat, r.originLng], {
                icon: dotIcon(leaflet, r),
                interactive: false,
                keyboard: false,
            }).addTo(m);
            const end = leaflet.marker([r.destLat, r.destLng], { icon: endIcon(leaflet, r), interactive: false, keyboard: false }).addTo(m);
            const pill = leaflet.marker([r.destLat, r.destLng], { icon: pillIcon(leaflet, r, false, Math.min(order, 12) * 90 + 500), keyboard: false, riseOnHover: true, title: r.label }).addTo(m);
            pill.on('click', () => onSelectRef.current?.(r.id));
            layers.current.set(r.id, { line, casing, dash, pill, dot, end, pts, ride: r });
            if (!cached) {
                loadRoute(r).then((road) => {
                    const l = layers.current.get(r.id);
                    if (road && l) {
                        l.pts = road;
                        setGeomTick((n) => n + 1);
                    }
                });
            }
        }
        layoutRef.current();
    }, [rides, ready]);

    // Lay routes out for the current zoom: routes leaving the same place get
    // parallel lanes (fanned by direction, tapering into the shared start),
    // and each price pin goes to the first spot along its own route that
    // doesn't collide with another pin.
    const layoutRef = useRef<() => void>(() => {});
    layoutRef.current = () => {
        const m = map.current;
        if (!m || layers.current.size === 0) return;
        const all = [...layers.current.values()];
        const groups = new Map<string, typeof all>();
        for (const l of all) {
            const k = `${l.ride.originLat.toFixed(2)},${l.ride.originLng.toFixed(2)}`;
            groups.set(k, [...(groups.get(k) ?? []), l]);
        }
        const offsetOf = new Map<string, number>();
        for (const g of groups.values()) {
            g.sort((a, b) => bearing(a.ride) - bearing(b.ride));
            g.forEach((l, i) => offsetOf.set(l.ride.id, (i - (g.length - 1) / 2) * 6));
        }
        const placed: { x: number; y: number; w: number; h: number }[] = [];
        for (const g of groups.values()) {
            const o = m.latLngToLayerPoint([g[0].ride.originLat, g[0].ride.originLng]);
            placed.push({ x: o.x - 22, y: o.y - 22, w: 44, h: 44 });
        }
        // Short routes first: they have the fewest places to put a pin.
        const order = all
            .map((l) => ({ l, shifted: offsetLine(m, l.pts, offsetOf.get(l.ride.id) ?? 0) }))
            .sort((a, b) => a.shifted.length - b.shifted.length);
        for (const { l, shifted } of order) {
            l.line.setLatLngs(shifted.latlngs);
            l.casing.setLatLngs(shifted.latlngs);
            l.dash.setLatLngs(shifted.latlngs);
            const w = (l.ride.label ?? '').length * 7.6 + 24;
            const h = 30;
            let best: { x: number; y: number } | null = null;
            // Routes too short to hold a pin at this zoom get their pin fanned
            // out around the start, pointing the way they go.
            const start = shifted.points[0] ?? m.latLngToLayerPoint([l.ride.originLat, l.ride.originLng]);
            const endP = shifted.points[shifted.points.length - 1] ?? start;
            const ang = Math.atan2(endP.y - start.y, endP.x - start.x);
            const candidates: { x: number; y: number }[] = shifted.length < 90
                ? [42, 66, 92].flatMap((rad) => [0, 0.5, -0.5, 1, -1, 1.6, -1.6, Math.PI].map((da) => ({ x: start.x + Math.cos(ang + da) * (rad + w / 4), y: start.y + Math.sin(ang + da) * rad })))
                : [1, 0.86, 0.72, 0.6, 0.48, 0.36].map((t) => pointAt(shifted.points, shifted.cum, t));
            for (const p of candidates) {
                const box = { x: p.x - w / 2, y: p.y - h / 2, w, h };
                if (!placed.some((q) => box.x < q.x + q.w + 4 && box.x + box.w + 4 > q.x && box.y < q.y + q.h + 4 && box.y + box.h + 4 > q.y)) {
                    best = p;
                    placed.push(box);
                    break;
                }
            }
            if (!best) {
                best = pointAt(shifted.points, shifted.cum, 1);
                placed.push({ x: best.x - w / 2, y: best.y - h / 2, w, h });
            }
            l.pill.setLatLng(m.layerPointToLatLng([best.x, best.y]));
        }
    };

    useEffect(() => {
        const m = map.current;
        if (!ready || !m) return;
        const on = () => layoutRef.current();
        m.on('zoomend', on);
        m.on('viewreset', on);
        return () => {
            m.off('zoomend', on);
            m.off('viewreset', on);
        };
    }, [ready]);

    useEffect(() => {
        layoutRef.current();
    }, [geomTick]);

    // Outline colour follows the theme.
    const [dark, setDark] = useState(false);
    useEffect(() => {
        const read = () => setDark(document.documentElement.classList.contains('dark'));
        read();
        const obs = new MutationObserver(read);
        obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => obs.disconnect();
    }, []);

    // Highlight the active / hovered ride.
    useEffect(() => {
        const leaflet = lib.current;
        if (!ready || !leaflet) return;
        const focus = activeId ?? hoverId ?? null;
        for (const r of rides) {
            const l = layers.current.get(r.id);
            if (!l) continue;
            const on = focus === r.id;
            const dim = focus !== null && !on;
            l.line.setStyle({ weight: on ? 6.5 : 4.5, opacity: dim ? 0.3 : 0.95 });
            l.casing.setStyle({ color: dark ? '#0b0b0d' : '#ffffff', weight: on ? 11 : 8, opacity: dim ? 0.35 : 0.9 });
            l.dash.setStyle({ opacity: on ? 0.95 : 0 });
            if (on) {
                l.casing.bringToFront();
                l.line.bringToFront();
                l.dash.bringToFront();
            }
            // Only swap the icon when the highlight changes, so the pop-in
            // animation on new pins isn't cut short.
            if ((pillState.current.get(r.id) ?? false) !== on) {
                l.pill.setIcon(pillIcon(leaflet, r, on));
                pillState.current.set(r.id, on);
            }
            l.pill.setZIndexOffset(on ? 1000 : 0);
            l.pill.setOpacity(dim ? 0.55 : 1);
            l.end.setOpacity(dim ? 0.4 : 1);
        }
    }, [activeId, hoverId, rides, ready, geomTick, dark]);

    // Fit the view: all rides, or the active one.
    const lastFit = useRef<string>('');
    useEffect(() => {
        const leaflet = lib.current;
        const m = map.current;
        if (!ready || !leaflet || !m || rides.length === 0) return;
        const target = activeId ? rides.filter((r) => r.id === activeId) : rides;
        const key = (activeId ?? 'all') + '|' + (fitKey ?? '') + '|' + rides.length + '|' + JSON.stringify(padding);
        if (key === lastFit.current) return;
        lastFit.current = key;
        const pts: LatLng[] = [];
        for (const r of target) {
            const l = layers.current.get(r.id);
            pts.push(...(l?.pts ?? [[r.originLat, r.originLng], [r.destLat, r.destLng]]));
        }
        if (pts.length === 0) return;
        m.invalidateSize();
        const size = m.getSize();
        if (size.x < 40 || size.y < 40) {
            lastFit.current = '';
            return;
        }
        // Shrink the padding if the floating panels would leave no room.
        const scaleX = Math.min(1, (size.x - 80) / Math.max(1, padding.left + padding.right));
        const scaleY = Math.min(1, (size.y - 80) / Math.max(1, padding.top + padding.bottom));
        const sx = Math.max(0, scaleX);
        const sy = Math.max(0, scaleY);
        const bounds = leaflet.latLngBounds(pts);
        try {
            m.flyToBounds(bounds, {
                paddingTopLeft: [padding.left * sx, padding.top * sy],
                paddingBottomRight: [padding.right * sx, padding.bottom * sy],
                maxZoom: activeId ? 13 : 12,
                duration: 0.7,
            });
        } catch {
            m.fitBounds(bounds, { maxZoom: 12 });
        }
    }, [rides, activeId, ready, fitKey, padding]);

    // Leaflet needs a nudge when its container resizes.
    useEffect(() => {
        if (!ready || !el.current) return;
        const ro = new ResizeObserver(() => map.current?.invalidateSize());
        ro.observe(el.current);
        return () => ro.disconnect();
    }, [ready]);

    return <div ref={el} className={`h-full w-full ${className}`} role="region" aria-label="Map of ride routes" />;
}

function bearing(r: MapRide) {
    return Math.atan2(r.destLat - r.originLat, r.destLng - r.originLng);
}

type Shifted = { latlngs: L.LatLng[]; points: L.Point[]; cum: number[]; length: number };

// Shift a line sideways by `px` screen pixels at the current zoom, easing
// the shift in over the first stretch so lanes fan out of the shared start
// and back in at the end so each route still finishes at its destination.
function offsetLine(m: L.Map, pts: LatLng[], px: number): Shifted {
    const raw = pts.map((p) => m.latLngToLayerPoint(p));
    const P: L.Point[] = [];
    for (const p of raw) if (!P.length || P[P.length - 1].distanceTo(p) > 0.5) P.push(p);
    if (P.length < 2) {
        const latlngs = pts.map((p) => m.layerPointToLatLng(m.latLngToLayerPoint(p)));
        return { latlngs, points: raw, cum: raw.map(() => 0), length: 0 };
    }
    const cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
    const total = cum[cum.length - 1];
    const ease = Math.min(40, total / 4);
    const out: L.Point[] = P.map((p, i) => {
        const a = P[Math.max(0, i - 1)];
        const b = P[Math.min(P.length - 1, i + 1)];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const k = px === 0 || ease === 0 ? 0 : Math.min(1, cum[i] / ease, (total - cum[i]) / ease);
        const s = px * k;
        return p.add([(-dy / len) * s, (dx / len) * s]);
    });
    const outCum = [0];
    for (let i = 1; i < out.length; i++) outCum.push(outCum[i - 1] + out[i].distanceTo(out[i - 1]));
    return { latlngs: out.map((p) => m.layerPointToLatLng(p)), points: out, cum: outCum, length: outCum[outCum.length - 1] };
}

function pointAt(points: L.Point[], cum: number[], t: number): { x: number; y: number } {
    if (points.length === 0) return { x: 0, y: 0 };
    const target = cum[cum.length - 1] * t;
    for (let i = 1; i < points.length; i++) {
        if (cum[i] >= target) {
            const seg = cum[i] - cum[i - 1] || 1;
            const f = (target - cum[i - 1]) / seg;
            return { x: points[i - 1].x + (points[i].x - points[i - 1].x) * f, y: points[i - 1].y + (points[i].y - points[i - 1].y) * f };
        }
    }
    const last = points[points.length - 1];
    return { x: last.x, y: last.y };
}

function endIcon(leaflet: typeof L, r: MapRide) {
    const color = /^#[0-9a-f]{3,8}$/i.test(r.color) ? r.color : '#FFB800';
    return leaflet.divIcon({ className: 'yt-end', html: `<span style="--c:${color}"></span>`, iconSize: [0, 0] });
}

function dotIcon(leaflet: typeof L, r: MapRide) {
    const color = /^#[0-9a-f]{3,8}$/i.test(r.color) ? r.color : '#FFB800';
    return leaflet.divIcon({ className: 'yt-dot', html: `<span style="--c:${color}"></span>`, iconSize: [0, 0] });
}

function pillIcon(leaflet: typeof L, r: MapRide, activeState: boolean, delayMs?: number) {
    const text = (r.label ?? '').replace(/[<>&"]/g, '');
    const color = /^#[0-9a-f]{3,8}$/i.test(r.color) ? r.color : '#FFB800';
    return leaflet.divIcon({
        className: `yt-pill${activeState ? ' is-active' : ''}${delayMs !== undefined ? ' is-new' : ''}`,
        html: `<span style="background:${color};--d:${delayMs ?? 0}ms">${text}</span>`,
        iconSize: [0, 0],
    });
}
