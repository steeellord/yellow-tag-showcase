'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useSWR from 'swr';
import { useUser } from '@clerk/nextjs';
import { CalendarDays, Search, X, RotateCcw, Sparkles, Plus, Car } from 'lucide-react';
import RideCard, { RideCardSkeleton, type CardBadge } from './RideCard';
import RideDetail from './RideDetail';
import EmptyState from './EmptyState';
import Dialog from './Dialog';
import { LogoIcon } from './Logo';
import { useUserContext } from '@/components/UserProvider';
import {
    getBlocked, inWindow, isOpenRide, RIDE_FILTERS, ROUTE_COLORS, rupees, sameDay, swrFetcher, TIME_WINDOWS, viewerPrice,
    type Ride, type RideFilter, type RideRequest, type TimeWindow, dayLabel,
} from '@/lib/yt';

const RideMap = dynamic(() => import('./RideMap'), { ssr: false, loading: () => <div className="h-full w-full bg-surface-3" /> });

export default function Explore() {
    const router = useRouter();
    const params = useSearchParams();
    const { isSignedIn } = useUser();
    const { user } = useUserContext();
    const { data, error, isLoading } = useSWR<{ rides: Ride[] }>('/api/rides', swrFetcher, { refreshInterval: 20000 });
    const { data: trips } = useSWR<{ hostedRides: Ride[]; myRequests: RideRequest[] }>(isSignedIn ? '/api/my-rides' : null, swrFetcher);
    const [query, setQuery] = useState(() => params.get('q') ?? '');
    const [filter, setFilter] = useState<RideFilter>('all');
    const [pickedDate, setPickedDate] = useState<Date | null>(null);
    const [windowSel, setWindowSel] = useState<TimeWindow>('any');
    const [dateOpen, setDateOpen] = useState(false);
    const [hoverId, setHoverId] = useState<string | null>(null);
    const [blocked, setBlockedIds] = useState<Set<string>>(new Set());
    const [isDesktop, setIsDesktop] = useState(true);
    const searchRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const selectedId = params.get('ride');

    useEffect(() => {
        const read = () => setBlockedIds(new Set(getBlocked().map((b) => b.id)));
        read();
        window.addEventListener('yt-blocked-change', read);
        return () => window.removeEventListener('yt-blocked-change', read);
    }, []);

    useEffect(() => {
        const mq = window.matchMedia('(min-width: 1024px)');
        const set = () => setIsDesktop(mq.matches);
        set();
        mq.addEventListener('change', set);
        return () => mq.removeEventListener('change', set);
    }, []);

    useEffect(() => {
        const focus = () => searchRef.current?.focus();
        window.addEventListener('yt-focus-search', focus);
        if (params.get('focus') === 'search') window.setTimeout(focus, 300);
        return () => window.removeEventListener('yt-focus-search', focus);
    }, [params]);

    const select = useCallback((id: string | null) => {
        const sp = new URLSearchParams(window.location.search);
        sp.delete('focus');
        if (id) sp.set('ride', id);
        else sp.delete('ride');
        const qs = sp.toString();
        router.replace(qs ? `/rides?${qs}` : '/rides', { scroll: false });
    }, [router]);

    const base = useMemo(() => (data?.rides ?? []).filter((r) => isOpenRide(r) && !blocked.has(r.hostId)), [data, blocked]);

    const filtered = useMemo(() => {
        const now = new Date();
        const tomorrow = new Date(now);
        tomorrow.setDate(now.getDate() + 1);
        const q = query.trim().toLowerCase();
        return base.filter((r) => {
            const d = new Date(r.departureTime);
            if (q && !(`${r.origin} ${r.destination}`.toLowerCase().includes(q))) return false;
            if (filter === 'soon' && d.getTime() - Date.now() > 3 * 3600_000) return false;
            if (filter === 'today' && !sameDay(d, now)) return false;
            if (filter === 'tomorrow' && !sameDay(d, tomorrow)) return false;
            if (filter === 'cheap' && !((viewerPrice(r) ?? Infinity) < 150)) return false;
            if (pickedDate && !sameDay(d, pickedDate)) return false;
            if (!inWindow(d, windowSel)) return false;
            return true;
        });
    }, [base, query, filter, pickedDate, windowSel]);

    const colorById = useMemo(() => new Map(filtered.map((r, i) => [r.id, ROUTE_COLORS[i % ROUTE_COLORS.length]])), [filtered]);
    const cheapestId = useMemo(() => {
        let best: { id: string; p: number } | null = null;
        for (const r of filtered) {
            const p = viewerPrice(r);
            if (p !== null && (!best || p < best.p)) best = { id: r.id, p };
        }
        return filtered.length > 1 ? best?.id ?? null : null;
    }, [filtered]);

    const myStatus = useMemo(() => {
        const m = new Map<string, string>();
        for (const r of trips?.myRequests ?? []) if (r.ride) m.set(r.ride.id, r.status);
        return m;
    }, [trips]);

    const badgeFor = (r: Ride): CardBadge | null => {
        if (user && r.hostId === user.id) return { text: 'Yours', tone: 'brand' };
        const s = myStatus.get(r.id);
        if (s === 'APPROVED') return { text: 'Joined', tone: 'ok' };
        if (s === 'PENDING') return { text: 'Requested', tone: 'brand' };
        if (r.id === cheapestId) return { text: 'Cheapest', tone: 'ok' };
        return null;
    };

    const mapRides = useMemo(
        () => filtered.map((r) => {
            const p = viewerPrice(r);
            return { id: r.id, color: colorById.get(r.id)!, label: p !== null ? rupees(p) : '₹ —', originLat: r.originLat, originLng: r.originLng, destLat: r.destLat, destLng: r.destLng };
        }),
        [filtered, colorById],
    );

    // j / k move through the list, Enter opens, Esc closes the detail.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const t = e.target as HTMLElement | null;
            if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) {
                if (e.key === 'Escape') (t as HTMLInputElement).blur();
                return;
            }
            if (document.querySelector('[role="dialog"]')) return;
            if (e.key === 'Escape' && selectedId) {
                select(null);
                return;
            }
            if (e.key !== 'j' && e.key !== 'k') return;
            if (filtered.length === 0) return;
            e.preventDefault();
            const idx = filtered.findIndex((r) => r.id === (selectedId ?? hoverId));
            const next = e.key === 'j' ? Math.min(filtered.length - 1, idx + 1) : Math.max(0, idx - 1);
            const id = filtered[idx < 0 ? 0 : next].id;
            select(id);
            listRef.current?.querySelector<HTMLElement>(`[data-ride-card="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [filtered, selectedId, hoverId, select]);

    const dateTitle = pickedDate ? (windowSel === 'any' ? dayLabel(pickedDate) : `${dayLabel(pickedDate)} · ${TIME_WINDOWS.find((w) => w.id === windowSel)?.title}`) : windowSel === 'any' ? 'Pick date' : TIME_WINDOWS.find((w) => w.id === windowSel)!.title;
    const anyFilter = filter !== 'all' || !!pickedDate || windowSel !== 'any' || !!query;
    const resetAll = () => {
        setFilter('all');
        setPickedDate(null);
        setWindowSel('any');
        setQuery('');
    };
    const heading = pickedDate || windowSel !== 'any' ? dateTitle : filter === 'all' ? 'Leaving soon' : RIDE_FILTERS.find((f) => f.id === filter)!.title;

    const panelPadding = useMemo(
        () => (isDesktop ? { left: 470, right: selectedId ? 500 : 60, top: 60, bottom: 60 } : { left: 30, right: 30, top: 30, bottom: 30 }),
        [isDesktop, selectedId],
    );

    const list = (
        <>
            <div className="flex items-center gap-2">
                <label className="relative flex-1">
                    <span className="sr-only">Search rides</span>
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-3" />
                    <input
                        ref={searchRef}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Where to?"
                        className="h-12 w-full rounded-full border border-line bg-surface-3/80 pl-12 pr-10 text-[1.02rem] font-medium placeholder:text-ink-3 focus:border-brand-fill focus:bg-surface focus:outline-none focus:shadow-[var(--ring)]"
                    />
                    {query ? (
                        <button className="icon-btn absolute right-1 top-1/2 !h-9 !w-9 -translate-y-1/2" onClick={() => setQuery('')} aria-label="Clear search"><X className="h-4 w-4" /></button>
                    ) : (
                        <kbd className="absolute right-4 top-1/2 hidden -translate-y-1/2 rounded-md border border-line px-1.5 text-xs text-ink-3 lg:block">/</kbd>
                    )}
                </label>
            </div>
            <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
                <button className="chip" data-selected={!!pickedDate || windowSel !== 'any'} onClick={() => setDateOpen(true)} aria-haspopup="dialog">
                    <CalendarDays className="h-4 w-4" /> {dateTitle}
                </button>
                {RIDE_FILTERS.map((f) => (
                    <button key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.title}</button>
                ))}
            </div>
            <div className="mt-4 flex items-center justify-between">
                <h1 className="display text-[1.55rem] font-extrabold">{heading}</h1>
                <span className="flex items-center gap-2 text-ink-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-ok" />
                    {filtered.length} open
                </span>
            </div>
        </>
    );

    const cards = (
        <div className="space-y-3 pb-6" ref={listRef}>
            {!isSignedIn && <WelcomeCard />}
            {isLoading ? (
                Array.from({ length: 3 }, (_, i) => <RideCardSkeleton key={i} />)
            ) : error ? (
                <div className="card p-6 text-center text-ink-2">Couldn&apos;t load rides. Check your connection and try again.</div>
            ) : filtered.length === 0 ? (
                <EmptyState
                    icon={anyFilter ? Search : Car}
                    title={anyFilter ? 'No rides match' : 'No rides yet'}
                    message={anyFilter ? 'Try another day or time, or clear the filters. You can also post this ride yourself.' : 'Be the first: post where you are heading and split the fare.'}
                    action={
                        <div className="flex flex-wrap justify-center gap-2">
                            {anyFilter && <button className="btn btn-secondary" onClick={resetAll}><RotateCcw className="h-4 w-4" /> Clear filters</button>}
                            <Link href="/create" className="btn btn-primary"><Plus className="h-4 w-4" /> Post a ride</Link>
                        </div>
                    }
                />
            ) : (
                filtered.map((r, i) => (
                    <div key={r.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
                        <RideCard
                            ride={r}
                            color={colorById.get(r.id)}
                            badge={badgeFor(r)}
                            selected={selectedId === r.id}
                            asMember={user?.id === r.hostId || myStatus.get(r.id) === 'APPROVED'}
                            onClick={() => select(r.id)}
                            onHover={(h) => setHoverId(h ? r.id : null)}
                        />
                    </div>
                ))
            )}
        </div>
    );

    const selectedColor = (selectedId && colorById.get(selectedId)) || '#FFC800';

    return (
        <div className="relative isolate lg:h-[calc(100dvh-4rem)]">
            {/* Map */}
            <div className="h-[42vh] w-full lg:absolute lg:inset-0 lg:h-full">
                <RideMap rides={mapRides} activeId={selectedId} hoverId={hoverId} onSelect={(id) => select(id)} padding={panelPadding} fitKey={`${filter}|${pickedDate?.toDateString()}|${windowSel}|${query}`} />
            </div>

            {/* Desktop: floating panels */}
            {isDesktop ? (
                <>
                    <section aria-label="Rides" className="glass absolute bottom-4 left-4 top-4 z-[1100] flex w-[430px] flex-col rounded-[30px] shadow-float">
                        <div className="px-4 pt-4">{list}</div>
                        <div className="scroll-thin mt-3 min-h-0 flex-1 overflow-y-auto px-4">{cards}</div>
                    </section>
                    {selectedId && (
                        <section aria-label="Ride details" className="animate-slide absolute bottom-4 right-4 top-4 z-[1100] w-[460px] overflow-hidden rounded-[30px] bg-surface shadow-float">
                            <RideDetail key={selectedId} rideId={selectedId} color={selectedColor} onClose={() => select(null)} />
                        </section>
                    )}
                </>
            ) : (
                <>
                    <section aria-label="Rides" className="relative z-[1100] -mt-6 rounded-t-[30px] bg-bg px-4 pt-5">
                        {list}
                        <div className="mt-3">{cards}</div>
                    </section>
                    <MobileDetail id={selectedId} color={selectedColor} onClose={() => select(null)} />
                </>
            )}

            <DateFilterDialog
                open={dateOpen}
                onClose={() => setDateOpen(false)}
                rides={base}
                date={pickedDate}
                setDate={setPickedDate}
                windowSel={windowSel}
                setWindow={setWindowSel}
            />
        </div>
    );
}

function MobileDetail({ id, color, onClose }: { id: string | null; color: string; onClose: () => void }) {
    if (!id || typeof document === 'undefined') return null;
    return createPortal(
        <div className="fixed inset-0 z-[90] flex flex-col bg-black/40" onClick={onClose}>
            <div className="animate-rise mt-10 flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[28px] bg-surface" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Ride details">
                <RideDetail key={id} rideId={id} color={color} onClose={onClose} />
            </div>
        </div>,
        document.body,
    );
}

function WelcomeCard() {
    return (
        <div className="card relative overflow-hidden p-5">
            <div className="absolute -right-8 -top-10 h-36 w-36 rounded-full bg-brand-fill/25 blur-2xl" aria-hidden />
            <div className="flex items-center gap-3">
                <LogoIcon size={46} />
                <div>
                    <div className="display text-lg font-extrabold leading-tight">Share the ride. Split the fare.</div>
                    <div className="text-sm text-ink-2">For VIT Vellore students</div>
                </div>
            </div>
            <p className="mt-3 text-[0.95rem] text-ink-2">Find someone heading to the airport, the station or home, and pay a fraction of the cab. Sign in with your college Google account to request a seat.</p>
            <div className="mt-4 flex gap-2">
                <Link href="/sign-in" className="btn btn-primary flex-1"><Sparkles className="h-4 w-4" /> Get started</Link>
                <Link href="/about" className="btn btn-secondary">How it works</Link>
            </div>
        </div>
    );
}

function DateFilterDialog({
    open, onClose, rides, date, setDate, windowSel, setWindow,
}: {
    open: boolean; onClose: () => void; rides: Ride[]; date: Date | null; setDate: (d: Date | null) => void; windowSel: TimeWindow; setWindow: (w: TimeWindow) => void;
}) {
    const days = useMemo(() => {
        const out: Date[] = [];
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        for (let i = 0; i < 21; i++) {
            const d = new Date(start);
            d.setDate(start.getDate() + i);
            out.push(d);
        }
        return out;
    }, []);
    const count = (day: Date | null, w: TimeWindow) =>
        rides.filter((r) => {
            const d = new Date(r.departureTime);
            return (!day || sameDay(d, day)) && inWindow(d, w);
        }).length;

    return (
        <Dialog
            open={open}
            onClose={onClose}
            title="When are you leaving?"
            footer={
                <div className="flex gap-2">
                    <button className="btn btn-ghost" onClick={() => { setDate(null); setWindow('any'); }}><RotateCcw className="h-4 w-4" /> Reset</button>
                    <button className="btn btn-primary flex-1" onClick={onClose}>Show {count(date, windowSel)} ride{count(date, windowSel) === 1 ? '' : 's'}</button>
                </div>
            }
        >
            <h3 className="label !mb-2">Day</h3>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7" role="listbox" aria-label="Day">
                {days.map((d) => {
                    const n = count(d, windowSel);
                    const sel = !!date && sameDay(d, date);
                    return (
                        <button
                            key={d.toISOString()}
                            role="option"
                            aria-selected={sel}
                            onClick={() => setDate(sel ? null : d)}
                            className={`flex flex-col items-center rounded-2xl border py-2 transition-colors ${sel ? 'border-brand-fill bg-brand-fill text-on-brand' : 'border-line hover:bg-surface-2'} ${n === 0 && !sel ? 'opacity-50' : ''}`}
                        >
                            <span className="text-[11px] font-semibold uppercase">{d.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                            <span className="num text-lg font-bold">{d.getDate()}</span>
                            <span className={`text-[11px] ${sel ? '' : 'text-ink-3'}`}>{n > 0 ? `${n} ride${n === 1 ? '' : 's'}` : '—'}</span>
                        </button>
                    );
                })}
            </div>
            <h3 className="label !mb-2 mt-5">Time of day</h3>
            <div className="list-group">
                {TIME_WINDOWS.map((w) => (
                    <label key={w.id} className="row cursor-pointer hover:bg-surface-2">
                        <input type="radio" name="window" checked={windowSel === w.id} onChange={() => setWindow(w.id)} className="h-4 w-4 accent-[var(--brand-fill)]" />
                        <span className="flex-1">
                            <span className="font-semibold">{w.title}</span>
                            <span className="ml-2 text-sm text-ink-3">{w.hint}</span>
                        </span>
                        <span className="text-sm text-ink-2">{count(date, w.id)}</span>
                    </label>
                ))}
            </div>
        </Dialog>
    );
}
