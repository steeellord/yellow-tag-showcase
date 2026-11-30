'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSWRConfig } from 'swr';
import { useUser } from '@clerk/nextjs';
import {
    ArrowLeft, ArrowRight, ArrowUpDown, Check, Clock, IndianRupee, Loader2, MapPin, Minus, Plus, Search, Snowflake, Sparkles, Users, X,
} from 'lucide-react';
import VehicleIcon from './VehicleIcon';
import { useToast } from './Toast';
import { playSound } from '@/lib/sound';
import { confetti } from '@/lib/confetti';
import { POPULAR_LOCATIONS } from '@/lib/constants';
import {
    api, dayLabel, getHostPrefs, haversineKm, kmLabel, rupees, setHostPrefs, shortPlace, suggestedFare, timeLabel, VEHICLES,
} from '@/lib/yt';

const RideMap = dynamic(() => import('./RideMap'), { ssr: false, loading: () => <div className="h-full w-full bg-surface-3" /> });

type Place = { label: string; lat: number; lng: number };
const STEPS = ['Where are you going?', 'When do you leave?', 'Your ride', 'Price & publish'] as const;
const QUICK = ['vit-main-gate', 'katpadi-railway-station', 'chennai-airport-maa', 'bengaluru-airport-blr', 'chennai-central-mas', 'vellore-fort', 'cmc-hospital', 'tirupati', 'pondicherry']
    .map((id) => POPULAR_LOCATIONS.find((l) => l.id === id)!)
    .filter(Boolean);
const toPlace = (l: { label: string; context?: string; lat: number; lng: number }): Place => ({ label: l.context ? `${l.label}, ${l.context}` : l.label, lat: l.lat, lng: l.lng });

export default function PostRide() {
    const router = useRouter();
    const toast = useToast();
    const { mutate } = useSWRConfig();
    const { isSignedIn, isLoaded } = useUser();
    const [step, setStep] = useState(0);
    const [origin, setOrigin] = useState<Place | null>(toPlace(POPULAR_LOCATIONS.find((l) => l.id === 'vit-main-gate')!));
    const [destination, setDestination] = useState<Place | null>(null);
    const [day, setDay] = useState(() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d;
    });
    const [time, setTime] = useState(() => {
        const d = new Date(Date.now() + 90 * 60000);
        d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15 % 60);
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    });
    const [vehicle, setVehicle] = useState('CAR');
    const [seats, setSeats] = useState(3);
    const [ac, setAc] = useState(true);
    const [model, setModel] = useState('');
    const [plate, setPlate] = useState('');
    const [phone, setPhone] = useState('');
    const [genderPref, setGenderPref] = useState('ANY');
    const [notes, setNotes] = useState('');
    const [cost, setCost] = useState('');
    const [busy, setBusy] = useState(false);
    const [posted, setPosted] = useState<{ id: string } | null>(null);

    // Remember the host's usual vehicle and contact, like the app does.
    useEffect(() => {
        const p = getHostPrefs();
        if (p.vehicle) setVehicle(p.vehicle);
        if (p.seats) setSeats(p.seats);
        if (typeof p.ac === 'boolean') setAc(p.ac);
        if (p.phone) setPhone(p.phone);
        if (p.model) setModel(p.model);
        if (p.plate) setPlate(p.plate);
        if (p.genderPref) setGenderPref(p.genderPref);
    }, []);

    const maxSeats = VEHICLES.find((v) => v.value === vehicle)?.max ?? 6;
    useEffect(() => {
        if (seats > maxSeats) setSeats(maxSeats);
    }, [maxSeats, seats]);

    const departure = useMemo(() => {
        const [h, m] = time.split(':').map(Number);
        const d = new Date(day);
        d.setHours(h || 0, m || 0, 0, 0);
        return d;
    }, [day, time]);

    const km = origin && destination ? haversineKm(origin.lat, origin.lng, destination.lat, destination.lng) : null;
    const suggestion = suggestedFare(km, vehicle, vehicle === 'CAR' && ac);
    const total = Number(cost.replace(/[^0-9]/g, '')) || 0;

    const phoneDigits = (() => {
        let d = phone.replace(/\D/g, '');
        if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
        if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
        return d;
    })();
    const phoneOk = phone.trim() === '' || /^[6-9]\d{9}$/.test(phoneDigits);

    const stepValid = [
        !!origin && !!destination && (origin.lat !== destination.lat || origin.lng !== destination.lng),
        departure.getTime() > Date.now() + 60_000,
        phoneOk && seats >= 1,
        total >= 0,
    ];

    const go = (n: number) => {
        if (n > step && !stepValid[step]) return;
        setStep(Math.max(0, Math.min(3, n)));
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const publish = async () => {
        if (!origin || !destination) return;
        setBusy(true);
        try {
            const res = await api<{ ride: { id: string } }>('/api/rides', {
                method: 'POST',
                json: {
                    origin: origin.label,
                    destination: destination.label,
                    originLat: origin.lat,
                    originLng: origin.lng,
                    destLat: destination.lat,
                    destLng: destination.lng,
                    departureTime: departure.toISOString(),
                    seats,
                    totalTripCost: total,
                    vehicleType: vehicle,
                    vehicleModel: model.trim() || null,
                    vehicleNumber: plate.trim().toUpperCase() || null,
                    ac: vehicle === 'CAR' ? ac : false,
                    contactNumber: phone.trim() ? phoneDigits : null,
                    genderPref,
                    notes: notes.trim() || null,
                },
            });
            setHostPrefs({ vehicle, seats, ac, phone: phone.trim() ? phoneDigits : '', model, plate, genderPref });
            playSound('publish');
            setPosted({ id: res.ride.id });
            window.setTimeout(() => confetti(), 120);
            mutate('/api/rides');
            mutate('/api/my-rides');
        } catch (e) {
            toast.error('Could not publish', (e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const reset = () => {
        setPosted(null);
        setDestination(null);
        setCost('');
        setNotes('');
        setStep(0);
    };

    if (isLoaded && !isSignedIn) {
        return (
            <div className="mx-auto max-w-md px-6 py-20 text-center">
                <h1 className="display text-2xl font-extrabold">Sign in to post a ride</h1>
                <p className="mt-2 text-ink-2">Hosting needs a Yellow Tag account so riders know who they are travelling with.</p>
                <Link href="/sign-in?redirect_url=/create" className="btn btn-primary mt-6">Sign in</Link>
            </div>
        );
    }

    if (posted) {
        return (
            <div className="grid min-h-[80dvh] place-items-center px-6">
                <div className="max-w-md text-center">
                    <span className="animate-pop mx-auto grid h-24 w-24 place-items-center rounded-full bg-brand-fill text-on-brand shadow-float">
                        <Check className="h-12 w-12" strokeWidth={3} />
                    </span>
                    <h1 className="display mt-6 text-3xl font-extrabold">Your ride is live</h1>
                    <p className="mt-2 text-ink-2">
                        {origin && shortPlace(origin.label)} → {destination && shortPlace(destination.label)} · {dayLabel(departure)}, {timeLabel(departure)}.
                        You&apos;ll get a notification as soon as someone asks to join.
                    </p>
                    <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:justify-center">
                        <Link href={`/rides?ride=${posted.id}`} className="btn btn-primary btn-lg">See it on the map</Link>
                        <Link href="/trips" className="btn btn-secondary btn-lg">Go to Trips</Link>
                    </div>
                    <button className="btn btn-ghost mt-2" onClick={reset}><Plus className="h-4 w-4" /> Post another ride</button>
                </div>
            </div>
        );
    }

    const preview = origin && destination ? [{ id: 'new', color: '#FFB800', label: total ? rupees(total / 2) : 'New', originLat: origin.lat, originLng: origin.lng, destLat: destination.lat, destLng: destination.lng }] : [];

    return (
        <div className="lg:grid lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
            <div className="mx-auto w-full max-w-[640px] px-5 pb-10 pt-6 lg:px-10 lg:pt-10">
                <div className="flex items-center justify-between">
                    <button className="icon-btn" onClick={() => (step === 0 ? router.back() : go(step - 1))} aria-label={step === 0 ? 'Back' : 'Previous step'}><ArrowLeft className="h-5 w-5" /></button>
                    <span className="text-sm font-semibold text-ink-2">Step {step + 1} of 4</span>
                    <Link href="/rides" className="icon-btn" aria-label="Close"><X className="h-5 w-5" /></Link>
                </div>
                <div className="mt-4 grid grid-cols-4 gap-1.5" aria-hidden>
                    {STEPS.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-colors duration-300 ${i <= step ? 'bg-brand-fill' : 'bg-surface-3'}`} />)}
                </div>
                <h1 className="display mt-6 text-[2rem] font-extrabold leading-tight">{STEPS[step]}</h1>

                <div key={step} className="animate-rise relative z-20 mt-6">
                    {step === 0 && (
                        <div className="space-y-3">
                            <LocationField label="From" value={origin} onChange={setOrigin} autoFocus={false} />
                            <div className="flex justify-center">
                                <button className="icon-btn border border-line bg-surface" onClick={() => { setOrigin(destination); setDestination(origin); }} aria-label="Swap pickup and drop"><ArrowUpDown className="h-4 w-4" /></button>
                            </div>
                            <LocationField label="To" value={destination} onChange={setDestination} autoFocus={!destination} />
                            {km !== null && <p className="pt-1 text-sm text-ink-2">About <strong className="text-ink">{kmLabel(km)}</strong> by road.</p>}
                        </div>
                    )}

                    {step === 1 && (
                        <div className="space-y-6">
                            <div>
                                <div className="label">Day</div>
                                <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                                    {Array.from({ length: 10 }, (_, i) => {
                                        const d = new Date();
                                        d.setHours(0, 0, 0, 0);
                                        d.setDate(d.getDate() + i);
                                        const sel = d.getTime() === day.getTime();
                                        return (
                                            <button key={i} onClick={() => setDay(d)} aria-pressed={sel} className={`flex w-[74px] shrink-0 flex-col items-center rounded-2xl border py-2.5 ${sel ? 'border-brand-fill bg-brand-fill text-on-brand' : 'border-line bg-surface hover:bg-surface-2'}`}>
                                                <span className="text-[11px] font-semibold uppercase">{i === 0 ? 'Today' : i === 1 ? 'Tmrw' : d.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                                                <span className="num text-xl font-bold">{d.getDate()}</span>
                                                <span className="text-[11px] opacity-70">{d.toLocaleDateString('en-IN', { month: 'short' })}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            <div>
                                <label className="label" htmlFor="post-time">Time</label>
                                <input id="post-time" type="time" className="field num !h-14 max-w-[220px] !text-2xl font-bold" value={time} onChange={(e) => setTime(e.target.value)} />
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {[
                                        ['6:00 AM', '06:00'], ['9:00 AM', '09:00'], ['1:00 PM', '13:00'], ['5:00 PM', '17:00'], ['9:00 PM', '21:00'],
                                    ].map(([t, v]) => <button key={v} className="chip" aria-pressed={time === v} onClick={() => setTime(v)}>{t}</button>)}
                                </div>
                            </div>
                            <div className={`flex items-center gap-3 rounded-2xl p-4 ${stepValid[1] ? 'bg-brand-wash' : 'bg-bad-wash text-bad'}`}>
                                <Clock className="h-5 w-5" />
                                <span className="font-semibold">{stepValid[1] ? `Leaving ${dayLabel(departure)} at ${timeLabel(departure)}` : 'Pick a time in the future'}</span>
                            </div>
                        </div>
                    )}

                    {step === 2 && (
                        <div className="space-y-6">
                            <div className="grid grid-cols-3 gap-3">
                                {VEHICLES.map((v) => (
                                    <button key={v.value} onClick={() => setVehicle(v.value)} aria-pressed={vehicle === v.value} className={`flex flex-col items-center gap-2 rounded-[22px] border-2 p-4 transition-colors ${vehicle === v.value ? 'border-brand-fill bg-brand-wash' : 'border-line bg-surface hover:bg-surface-2'}`}>
                                        <VehicleIcon type={v.value} className="h-9 w-9" />
                                        <span className="font-semibold">{v.title}</span>
                                        <span className="text-xs text-ink-3">up to {v.max} rider{v.max === 1 ? '' : 's'}</span>
                                    </button>
                                ))}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-line bg-surface p-4">
                                <div>
                                    <div className="flex items-center gap-2 font-semibold"><Users className="h-5 w-5 text-brand" /> Seats for riders</div>
                                    <div className="text-sm text-ink-2">Not counting you</div>
                                </div>
                                <div className="flex items-center gap-1 rounded-full bg-surface-3 p-1">
                                    <button className="icon-btn !h-10 !w-10 bg-surface" onClick={() => setSeats(Math.max(1, seats - 1))} disabled={seats <= 1} aria-label="One seat fewer"><Minus className="h-4 w-4" /></button>
                                    <span className="num w-10 text-center text-xl font-bold" aria-live="polite">{seats}</span>
                                    <button className="icon-btn !h-10 !w-10 bg-surface" onClick={() => setSeats(Math.min(maxSeats, seats + 1))} disabled={seats >= maxSeats} aria-label="One seat more"><Plus className="h-4 w-4" /></button>
                                </div>
                            </div>
                            {vehicle === 'CAR' && (
                                <label className="flex cursor-pointer items-center justify-between rounded-[22px] border border-line bg-surface p-4">
                                    <span className="flex items-center gap-2 font-semibold"><Snowflake className="h-5 w-5 text-info" /> Air conditioning</span>
                                    <Toggle checked={ac} onChange={setAc} label="Air conditioning" />
                                </label>
                            )}
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="label" htmlFor="post-model">Model (optional)</label>
                                    <input id="post-model" className="field" maxLength={50} placeholder={vehicle === 'AUTO' ? 'e.g. Bajaj RE' : 'e.g. Swift Dzire'} value={model} onChange={(e) => setModel(e.target.value)} />
                                </div>
                                <div>
                                    <label className="label" htmlFor="post-plate">Number plate (optional)</label>
                                    <input id="post-plate" className="field uppercase" maxLength={20} placeholder="TN 23 AB 1234" value={plate} onChange={(e) => setPlate(e.target.value)} />
                                </div>
                                <div>
                                    <label className="label" htmlFor="post-phone">Your phone (only riders you approve see it)</label>
                                    <input id="post-phone" className={`field ${phoneOk ? '' : '!border-bad'}`} inputMode="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!phoneOk} />
                                    {!phoneOk && <p className="mt-1 text-xs text-bad">Enter a 10-digit Indian mobile number.</p>}
                                </div>
                                <div>
                                    <span className="label">Who can join</span>
                                    <div className="seg" role="tablist">
                                        <button role="tab" aria-selected={genderPref === 'ANY'} onClick={() => setGenderPref('ANY')}>Anyone</button>
                                        <button role="tab" aria-selected={genderPref === 'SAME_GENDER'} onClick={() => setGenderPref('SAME_GENDER')}>Same gender</button>
                                    </div>
                                </div>
                            </div>
                            <div>
                                <label className="label" htmlFor="post-notes">Notes for riders (optional)</label>
                                <textarea id="post-notes" className="field" maxLength={1000} placeholder="Meeting point, luggage space, flight time…" value={notes} onChange={(e) => setNotes(e.target.value)} />
                            </div>
                        </div>
                    )}

                    {step === 3 && (
                        <div className="space-y-5">
                            <div className="rounded-[24px] border border-line bg-surface p-5">
                                <label className="label" htmlFor="post-cost">Total trip cost</label>
                                <div className="flex items-baseline gap-1">
                                    <span className="num text-[2.4rem] font-extrabold text-brand">₹</span>
                                    <input
                                        id="post-cost"
                                        inputMode="numeric"
                                        autoFocus
                                        className="num w-full bg-transparent text-[3rem] font-extrabold leading-none outline-none placeholder:text-ink-3"
                                        placeholder="0"
                                        value={cost}
                                        onChange={(e) => setCost(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                                    />
                                </div>
                                {suggestion !== null && (
                                    <button className="chip mt-3" onClick={() => setCost(String(suggestion))}>
                                        <Sparkles className="h-4 w-4 text-brand" /> Suggested {rupees(suggestion)} for {kmLabel(km!)}
                                    </button>
                                )}
                                <p className="mt-3 text-sm text-ink-2">Enter what the whole trip costs. It&apos;s split equally between you and everyone who joins.</p>
                            </div>
                            {total > 0 && (
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="rounded-[22px] bg-brand-wash p-4">
                                        <div className="text-sm font-semibold text-ink-2">First rider joins</div>
                                        <div className="num mt-1 text-2xl font-extrabold">{rupees(total / 2)} <span className="text-base font-semibold text-ink-2">each</span></div>
                                    </div>
                                    <div className="rounded-[22px] bg-surface-3 p-4">
                                        <div className="text-sm font-semibold text-ink-2">When full ({seats + 1})</div>
                                        <div className="num mt-1 text-2xl font-extrabold">{rupees(total / (seats + 1))} <span className="text-base font-semibold text-ink-2">each</span></div>
                                    </div>
                                </div>
                            )}
                            <div className="list-group">
                                <Summary label="Route" value={`${origin ? shortPlace(origin.label) : '—'} → ${destination ? shortPlace(destination.label) : '—'}`} onEdit={() => go(0)} />
                                <Summary label="Leaving" value={`${dayLabel(departure)}, ${timeLabel(departure)}`} onEdit={() => go(1)} />
                                <Summary label="Ride" value={`${VEHICLES.find((v) => v.value === vehicle)?.title}${vehicle === 'CAR' && ac ? ' · AC' : ''} · ${seats} seat${seats === 1 ? '' : 's'}${genderPref === 'SAME_GENDER' ? ' · same gender' : ''}`} onEdit={() => go(2)} />
                            </div>
                        </div>
                    )}
                </div>

                <div className="sticky bottom-[92px] z-10 mt-8 md:bottom-4">
                    {step < 3 ? (
                        <button className="btn btn-primary btn-lg w-full shadow-float" onClick={() => go(step + 1)} disabled={!stepValid[step]}>
                            Continue <ArrowRight className="h-5 w-5" />
                        </button>
                    ) : (
                        <button className="btn btn-primary btn-lg w-full shadow-float" onClick={publish} disabled={busy || !stepValid.every(Boolean)}>
                            {busy ? <><Loader2 className="h-5 w-5 animate-spin" /> Publishing…</> : <><IndianRupee className="h-5 w-5" /> Publish ride</>}
                        </button>
                    )}
                </div>
            </div>

            <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] p-4 pl-0 lg:block" aria-label="Route preview">
                <div className="relative isolate h-full overflow-hidden rounded-[30px] border border-line shadow-card">
                    <RideMap rides={preview} activeId={preview.length ? 'new' : null} interactive padding={{ left: 70, right: 70, top: 90, bottom: 70 }} />
                    <div className="glass absolute left-4 right-4 top-4 z-[1100] rounded-[22px] p-4">
                        <div className="text-xs font-semibold uppercase tracking-wide text-ink-3">Preview</div>
                        <div className="display mt-1 text-lg font-bold">
                            {origin ? shortPlace(origin.label) : 'Pickup'} → {destination ? shortPlace(destination.label) : 'Where to?'}
                        </div>
                        <div className="text-sm text-ink-2">{dayLabel(departure)}, {timeLabel(departure)}{km !== null ? ` · ${kmLabel(km)}` : ''}</div>
                    </div>
                </div>
            </aside>
        </div>
    );
}

function Summary({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
    return (
        <div className="row">
            <span className="w-20 text-sm text-ink-2">{label}</span>
            <span className="flex-1 font-semibold">{value}</span>
            <button className="text-sm font-semibold text-brand hover:underline" onClick={onEdit}>Edit</button>
        </div>
    );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            onClick={(e) => { e.preventDefault(); onChange(!checked); }}
            className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${checked ? 'bg-ok' : 'bg-surface-3'}`}
        >
            <span className={`absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
        </button>
    );
}

function LocationField({ label, value, onChange, autoFocus }: { label: string; value: Place | null; onChange: (p: Place | null) => void; autoFocus?: boolean }) {
    const [text, setText] = useState('');
    const [open, setOpen] = useState(false);
    const [results, setResults] = useState<Place[]>([]);
    const [loading, setLoading] = useState(false);
    const [hi, setHi] = useState(0);
    const boxRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (autoFocus) inputRef.current?.focus();
    }, [autoFocus]);

    useEffect(() => {
        const q = text.trim();
        if (q.length < 2) {
            setResults([]);
            return;
        }
        // Known places first: every typed word must start a word of the
        // place name ("chennai air" → Chennai International Airport).
        const words = (t: string) => t.toLowerCase().replace(/bangalore/g, 'bengaluru').split(/[^a-z0-9]+/).filter(Boolean);
        const qw = words(q);
        const local = POPULAR_LOCATIONS
            .filter((l) => {
                const lw = words(`${l.label} ${l.context}`);
                return qw.every((w) => lw.some((x) => x.startsWith(w)));
            })
            .slice(0, 5)
            .map(toPlace);
        setResults(local);
        setLoading(true);
        const t = window.setTimeout(async () => {
            try {
                const data = await api<{ results: { label: string; lat: number; lng: number }[] }>(`/api/geocode?q=${encodeURIComponent(q)}`);
                const remote = (data.results ?? []).map((r) => ({ label: r.label, lat: r.lat, lng: r.lng }));
                const seen = new Set(local.map((l) => shortPlace(l.label).toLowerCase()));
                setResults([...local, ...remote.filter((r) => !seen.has(shortPlace(r.label).toLowerCase()))].slice(0, 7));
            } catch {
                /* keep local matches */
            } finally {
                setLoading(false);
            }
        }, 350);
        return () => window.clearTimeout(t);
    }, [text]);

    useEffect(() => {
        const onDoc = (e: MouseEvent) => {
            if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, []);

    const options = text.trim().length >= 2 ? results : QUICK.map(toPlace);
    const pick = (p: Place) => {
        onChange(p);
        setText('');
        setOpen(false);
    };

    return (
        <div ref={boxRef} className="relative">
            <div className={`flex items-center gap-3 rounded-[20px] border bg-surface px-4 py-3 transition-shadow ${open ? 'border-brand-fill shadow-[var(--ring)]' : 'border-line'}`}>
                <MapPin className={`h-5 w-5 shrink-0 ${label === 'From' ? 'text-ink-3' : 'text-brand'}`} />
                <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold uppercase tracking-wide text-ink-3">{label}</div>
                    <input
                        ref={inputRef}
                        role="combobox"
                        aria-expanded={open}
                        aria-autocomplete="list"
                        aria-label={label}
                        className="w-full bg-transparent text-[1.05rem] font-semibold outline-none placeholder:font-medium placeholder:text-ink-3"
                        placeholder={value ? shortPlace(value.label) : label === 'From' ? 'Pickup point' : 'Where to?'}
                        value={open ? text : value ? value.label : text}
                        onFocus={() => { setOpen(true); setText(''); setHi(0); }}
                        onChange={(e) => { setText(e.target.value); setOpen(true); setHi(0); }}
                        onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(options.length - 1, h + 1)); }
                            if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
                            if (e.key === 'Enter' && options[hi]) { e.preventDefault(); pick(options[hi]); inputRef.current?.blur(); }
                            if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); }
                        }}
                    />
                </div>
                {loading ? <Loader2 className="h-4 w-4 animate-spin text-ink-3" /> : <Search className="h-4 w-4 text-ink-3" />}
            </div>
            {open && (
                <ul role="listbox" className="animate-fade absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-80 overflow-y-auto rounded-[20px] border border-line bg-surface p-1.5 shadow-float">
                    {text.trim().length < 2 && <li className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-ink-3">Popular</li>}
                    {options.length === 0 && !loading && <li className="px-3 py-3 text-sm text-ink-2">No places found. Try a nearby landmark.</li>}
                    {options.map((p, i) => (
                        <li key={p.label + i} role="option" aria-selected={i === hi}>
                            <button
                                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${i === hi ? 'bg-surface-2' : 'hover:bg-surface-2'}`}
                                onMouseEnter={() => setHi(i)}
                                onClick={() => pick(p)}
                            >
                                <MapPin className="h-4 w-4 shrink-0 text-ink-3" />
                                <span className="min-w-0">
                                    <span className="block truncate font-semibold">{shortPlace(p.label)}</span>
                                    <span className="block truncate text-xs text-ink-3">{p.label.split(',').slice(1).join(',').trim()}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
