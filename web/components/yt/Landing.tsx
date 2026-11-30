'use client';

/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { ArrowRight, BadgeCheck, Ban, Clock3, Flag, MessagesSquare, ShieldCheck, Ticket, Users } from 'lucide-react';
import { POPULAR_LOCATIONS } from '@/lib/constants';
import { AVATAR_COLLECTIONS, haversineKm, isOpenRide, kmLabel, rupees, suggestedFare, swrFetcher, type Ride } from '@/lib/yt';

const ROUTES = [
    ['vit-main-gate', 'chennai-airport-maa'],
    ['vit-main-gate', 'katpadi-railway-station'],
    ['vit-main-gate', 'bengaluru-airport-blr'],
    ['vit-main-gate', 'chennai-central-mas'],
    ['vit-main-gate', 'pondicherry'],
    ['vit-main-gate', 'tirupati'],
].map(([a, b]) => [POPULAR_LOCATIONS.find((l) => l.id === a)!, POPULAR_LOCATIONS.find((l) => l.id === b)!] as const);

function useReveal() {
    useEffect(() => {
        const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
        if (!('IntersectionObserver' in window)) {
            els.forEach((e) => e.classList.add('is-in'));
            return;
        }
        const io = new IntersectionObserver((entries) => {
            for (const e of entries) {
                if (e.isIntersecting) {
                    e.target.classList.add('is-in');
                    io.unobserve(e.target);
                }
            }
        }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
        els.forEach((e) => io.observe(e));
        return () => io.disconnect();
    }, []);
}

export default function Landing() {
    const { data } = useSWR<{ rides: Ride[] }>('/api/rides', swrFetcher, { refreshInterval: 30000 });
    const open = useMemo(() => (data?.rides ?? []).filter(isOpenRide), [data]);
    useReveal();

    return (
        <div className="-mt-16">
            <Hero openCount={data ? open.length : null} />
            <Routes rides={open} />
            <HowItWorks />
            <SplitCalculator />
            <Safety />
            <AvatarStrip />
            <FinalCta />
        </div>
    );
}

function Hero({ openCount }: { openCount: number | null }) {
    const stage = useRef<HTMLDivElement>(null);
    const onMove = (e: React.MouseEvent) => {
        const el = stage.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        el.style.setProperty('--rx', `${(-y * 6).toFixed(2)}deg`);
        el.style.setProperty('--ry', `${(x * 8).toFixed(2)}deg`);
    };
    return (
        <section className="on-yellow relative overflow-hidden bg-[#FFC800] pt-16 text-[#141417]" onMouseMove={onMove}>
            <div className="pointer-events-none absolute -right-40 -top-40 h-[620px] w-[620px] rounded-full bg-white/25 blur-3xl" aria-hidden />
            <div className="mx-auto grid max-w-[1240px] items-center gap-10 px-6 pb-20 pt-12 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-16">
                <div className="relative z-10 min-w-0">
                    <span className="hero-in inline-flex items-center gap-2 rounded-full bg-[#141417] px-3.5 py-1.5 text-sm font-semibold text-[#FFC800]" style={{ ['--i' as string]: 0 }}>
                        <span className="relative flex h-2 w-2">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#33C78C] opacity-75" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#33C78C]" />
                        </span>
                        {openCount === null ? 'Rides from VIT Vellore' : openCount === 0 ? 'Be the first to post today' : `${openCount} ride${openCount === 1 ? '' : 's'} open right now`}
                    </span>
                    <h1 className="display hero-in mt-6 text-[2.55rem] font-extrabold leading-[0.98] sm:text-[4rem] xl:text-[4.6rem]" style={{ ['--i' as string]: 1 }}>
                        <span className="block">Going home?</span>
                        <span className="block sm:whitespace-nowrap">Someone&apos;s going</span>
                        <span className="relative inline-block whitespace-nowrap">
                            your way.
                            <svg className="absolute -bottom-3 left-0 h-4 w-full" viewBox="0 0 300 14" preserveAspectRatio="none" aria-hidden>
                                <path d="M3 10 C 80 3, 220 2, 297 8" fill="none" stroke="#141417" strokeWidth="5" strokeLinecap="round" className="hero-underline" />
                            </svg>
                        </span>
                    </h1>
                    <p className="hero-in mt-7 max-w-[34rem] text-lg font-medium leading-relaxed text-[#141417]/75" style={{ ['--i' as string]: 2 }}>
                        Yellow Tag is the ride board for VIT Vellore. Find students heading to the airport, the station or your city, share the cab, and split the fare fairly.
                    </p>
                    <div className="hero-in mt-8 flex flex-wrap gap-3" style={{ ['--i' as string]: 3 }}>
                        <Link href="/rides" className="btn btn-lg bg-[#141417] text-[#FFC800] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.6)] hover:bg-black">
                            Find a ride <ArrowRight className="h-5 w-5" />
                        </Link>
                        <Link href="/create" className="btn btn-lg bg-white/70 text-[#141417] hover:bg-white">Offer a ride</Link>
                    </div>
                    <ul className="hero-in mt-9 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-[#141417]/80" style={{ ['--i' as string]: 4 }}>
                        <li className="flex items-center gap-2"><BadgeCheck className="h-4 w-4" /> Student accounts</li>
                        <li className="flex items-center gap-2"><Ticket className="h-4 w-4" /> Boarding OTP</li>
                        <li className="flex items-center gap-2"><MessagesSquare className="h-4 w-4" /> Group chat per ride</li>
                    </ul>
                </div>

                <div ref={stage} className="hero-stage relative mx-auto h-[460px] w-full min-w-0 max-w-[520px] sm:h-[540px] lg:h-[620px]" aria-hidden>
                    <div className="hero-phone hero-phone-back">
                        <Phone src="/app/chat.jpg" />
                    </div>
                    <div className="hero-phone hero-phone-front">
                        <Phone src="/app/explore.jpg" />
                    </div>
                    <div className="hero-chip absolute left-0 top-[18%] hidden rounded-2xl bg-white p-3 pr-4 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.35)] sm:flex sm:items-center sm:gap-3">
                        <img src="/logo-192.png" alt="" className="h-9 w-9 rounded-[10px]" />
                        <div className="text-left">
                            <div className="text-sm font-bold">Diya wants to join</div>
                            <div className="text-xs text-[#141417]/60">VIT → Chennai Airport · 1 seat</div>
                        </div>
                    </div>
                    <div className="hero-chip hero-chip-2 absolute bottom-[14%] right-0 hidden rounded-2xl bg-[#141417] p-3 px-4 text-left text-white shadow-[0_20px_40px_-15px_rgba(0,0,0,0.5)] sm:block">
                        <div className="text-xs font-semibold text-white/60">Fare is now</div>
                        <div className="num text-2xl font-extrabold text-[#FFC800]">₹500 each</div>
                    </div>
                </div>
            </div>
            <div className="yt-road h-3 w-full" aria-hidden />
        </section>
    );
}

function Phone({ src }: { src: string }) {
    return (
        <div className="relative rounded-[46px] bg-[#0d0d0f] p-[10px] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.55),inset_0_0_0_2px_#2a2a2e]">
            <img src={src} alt="" className="block w-full rounded-[37px]" loading="eager" />
        </div>
    );
}

function Section({ eyebrow, title, intro, children, id, className = '' }: { eyebrow: string; title: React.ReactNode; intro?: string; children: React.ReactNode; id?: string; className?: string }) {
    return (
        <section id={id} className={`mx-auto max-w-[1240px] px-6 py-20 lg:py-28 ${className}`}>
            <div data-reveal className="reveal max-w-2xl">
                <div className="text-sm font-bold uppercase tracking-[0.14em] text-brand">{eyebrow}</div>
                <h2 className="display mt-3 text-[2.2rem] font-extrabold leading-[1.05] sm:text-[2.8rem]">{title}</h2>
                {intro && <p className="mt-4 text-lg text-ink-2">{intro}</p>}
            </div>
            {children}
        </section>
    );
}

function Routes({ rides }: { rides: Ride[] }) {
    return (
        <Section eyebrow="Where students go" title="The trips everyone takes, cheaper together." intro="Typical cab fares for the routes VIT runs on, and what each person pays when four of you share.">
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {ROUTES.map(([from, to], i) => {
                    const km = haversineKm(from.lat, from.lng, to.lat, to.lng);
                    const total = suggestedFare(km, km < 8 ? 'AUTO' : 'CAR', km >= 8) ?? 0;
                    const each = total / 4;
                    const live = rides.filter((r) => haversineKm(r.destLat, r.destLng, to.lat, to.lng) < 12).length;
                    return (
                        <Link
                            key={to.id}
                            href={`/rides?q=${encodeURIComponent(to.label.split(' (')[0].split(' Railway')[0])}`}
                            data-reveal
                            style={{ ['--i' as string]: i }}
                            className="reveal card spotlight group flex flex-col p-6 transition-transform duration-300 hover:-translate-y-1 hover:shadow-card"
                            onMouseMove={(e) => {
                                const r = e.currentTarget.getBoundingClientRect();
                                e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
                                e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
                            }}
                        >
                            <div className="flex items-center justify-between text-sm text-ink-2">
                                <span>From VIT · {kmLabel(km)}</span>
                                {live > 0 ? <span className="badge badge-ok">{live} open</span> : <span className="badge">No rides yet</span>}
                            </div>
                            <div className="display mt-4 text-2xl font-extrabold leading-tight">{to.label.replace(/ \(.*\)/, '')}</div>
                            <div className="mt-6 flex items-end justify-between">
                                <div>
                                    <div className="text-xs font-semibold uppercase tracking-wide text-ink-3">Cab for the trip</div>
                                    <div className="num text-lg font-bold text-ink-2 line-through decoration-ink-3/60">{rupees(total)}</div>
                                </div>
                                <div className="text-right">
                                    <div className="text-xs font-semibold uppercase tracking-wide text-ink-3">Shared by 4</div>
                                    <div className="num text-3xl font-extrabold">{rupees(each)}</div>
                                </div>
                            </div>
                            <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                                See rides <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                            </span>
                        </Link>
                    );
                })}
            </div>
            <p className="mt-4 text-xs text-ink-3">Estimates use about ₹12–14/km for a car and ₹16/km for an auto on the road distance. The host sets the real price.</p>
        </Section>
    );
}

function HowItWorks() {
    const steps = [
        { img: '/app/explore.jpg', n: '01', title: 'Find a ride on the map', text: 'Every open ride is drawn on the road it takes, with the price per seat. Filter by day and time of day.' },
        { img: '/app/host.jpg', n: '02', title: 'Or host your own in four steps', text: 'Pick the route and time, choose car, auto or bike. We suggest a fair total for the distance.' },
        { img: '/app/chat.jpg', n: '03', title: 'Ride together', text: 'Once the host approves you, you get a boarding OTP and a group chat for that ride. The fare re-splits as people join.' },
    ];
    return (
        <div className="bg-surface">
            <Section id="how" eyebrow="How it works" title="From “anyone going?” to a booked seat in a minute.">
                <div className="mt-14 grid gap-10 md:grid-cols-3">
                    {steps.map((s, i) => (
                        <div key={s.n} data-reveal style={{ ['--i' as string]: i }} className="reveal">
                            <div className="relative mx-auto max-w-[280px] transition-transform duration-500 hover:-translate-y-2">
                                <Phone src={s.img} />
                            </div>
                            <div className="mt-8 flex items-baseline gap-3">
                                <span className="num text-sm font-bold text-brand">{s.n}</span>
                                <h3 className="display text-xl font-extrabold">{s.title}</h3>
                            </div>
                            <p className="mt-2 text-ink-2">{s.text}</p>
                        </div>
                    ))}
                </div>
            </Section>
        </div>
    );
}

function SplitCalculator() {
    const [total, setTotal] = useState(2400);
    const [people, setPeople] = useState(4);
    const each = Math.round(total / people);
    const saved = total - each;
    return (
        <Section eyebrow="Fair split" title="Everyone pays the same share. Including the host." intro="The host enters what the whole trip costs. Each person pays an equal part, and the number drops every time someone joins.">
            <div data-reveal className="reveal mt-10 grid gap-6 rounded-[32px] border border-line bg-surface p-6 sm:p-10 lg:grid-cols-[1fr_1fr]">
                <div className="space-y-8">
                    <div>
                        <div className="flex items-baseline justify-between">
                            <label htmlFor="calc-total" className="font-semibold">Total trip cost</label>
                            <span className="num text-2xl font-extrabold">{rupees(total)}</span>
                        </div>
                        <input id="calc-total" type="range" min={100} max={6000} step={50} value={total} onChange={(e) => setTotal(Number(e.target.value))} className="yt-range mt-4 w-full" />
                    </div>
                    <div>
                        <div className="font-semibold">People in the ride</div>
                        <div className="mt-3 grid grid-cols-6 gap-2" role="radiogroup" aria-label="People in the ride">
                            {[1, 2, 3, 4, 5, 6].map((n) => (
                                <button key={n} role="radio" aria-checked={people === n} onClick={() => setPeople(n)} className={`num h-12 rounded-2xl text-lg font-bold transition-colors ${people === n ? 'bg-brand-fill text-on-brand' : 'bg-surface-3 hover:bg-surface-2'}`}>
                                    {n}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
                <div className="flex flex-col justify-between rounded-[24px] bg-[#141417] p-7 text-white">
                    <div className="text-sm font-semibold text-white/60">You pay</div>
                    <div className="num mt-1 text-[4rem] font-extrabold leading-none text-[#FFC800]" aria-live="polite">{rupees(each)}</div>
                    <div className="mt-6 flex gap-1.5" aria-hidden>
                        {Array.from({ length: 6 }, (_, i) => (
                            <span key={i} className="h-2.5 flex-1 rounded-full transition-colors duration-300" style={{ background: i < people ? '#FFC800' : 'rgba(255,255,255,0.12)' }} />
                        ))}
                    </div>
                    <div className="mt-6 text-white/70">
                        {people === 1 ? 'Riding alone. Post the ride and let others join to bring it down.' : <>You save <strong className="text-white">{rupees(saved)}</strong> compared with taking the cab alone.</>}
                    </div>
                </div>
            </div>
        </Section>
    );
}

function Safety() {
    const items = [
        { icon: BadgeCheck, title: 'Real student profiles', text: 'Sign in with your college Google account. Names, avatars and trust scores are visible before you ride.' },
        { icon: Ticket, title: 'Boarding OTP', text: 'Approved riders get a 4-digit code to show the host at pickup, so both sides know it’s the right car.' },
        { icon: Users, title: 'Same-gender rides', text: 'Hosts can limit a ride to riders of their own gender.' },
        { icon: Flag, title: 'Report and block', text: 'Report anyone in two taps. Reports are private and reviewed by the team.' },
        { icon: Clock3, title: 'Chats that expire', text: 'Ride chats close a day after the trip. Phone numbers only go to approved riders.' },
        { icon: Ban, title: 'No payments in the app', text: 'Settle the split in person by UPI or cash. Nobody can ask you to pay through a link.' },
    ];
    return (
        <div className="bg-[#0c0c0e] text-white">
            <section className="mx-auto max-w-[1240px] px-6 py-20 lg:py-28">
                <div data-reveal className="reveal flex flex-wrap items-end justify-between gap-6">
                    <div className="max-w-2xl">
                        <div className="text-sm font-bold uppercase tracking-[0.14em] text-[#FFC800]">Safety</div>
                        <h2 className="display mt-3 text-[2.2rem] font-extrabold leading-[1.05] sm:text-[2.8rem]">Know who you&apos;re riding with.</h2>
                    </div>
                    <Link href="/safety" className="btn bg-white/10 text-white hover:bg-white/15"><ShieldCheck className="h-4 w-4" /> Safety Center</Link>
                </div>
                <div className="mt-12 grid gap-px overflow-hidden rounded-[28px] bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((it, i) => (
                        <div key={it.title} data-reveal style={{ ['--i' as string]: i }} className="reveal bg-[#0c0c0e] p-7 transition-colors hover:bg-[#141417]">
                            <it.icon className="h-6 w-6 text-[#FFC800]" />
                            <h3 className="mt-5 text-lg font-bold">{it.title}</h3>
                            <p className="mt-2 text-sm leading-relaxed text-white/60">{it.text}</p>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );
}

function AvatarStrip() {
    const all = AVATAR_COLLECTIONS.filter((c) => c.id !== 'signature').flatMap((c) => [...c.assets]);
    const rowA = all.slice(0, 26);
    const rowB = all.slice(26, 52);
    return (
        <section className="overflow-hidden py-20 lg:py-28">
            <div data-reveal className="reveal mx-auto max-w-[1240px] px-6">
                <div className="text-sm font-bold uppercase tracking-[0.14em] text-brand">Your tag</div>
                <h2 className="display mt-3 max-w-2xl text-[2.2rem] font-extrabold leading-[1.05] sm:text-[2.8rem]">Pick an avatar. Unlock more by riding.</h2>
                <p className="mt-4 max-w-2xl text-lg text-ink-2">People and characters from day one. Liquid after 3 rides, Host after your first hosted ride, Legend after 10.</p>
            </div>
            <div className="mt-12 space-y-4" aria-hidden>
                {[rowA, rowB].map((row, r) => (
                    <div key={r} className="marquee-mask">
                        <div className={`marquee ${r === 1 ? 'marquee-rev' : ''}`}>
                            {[...row, ...row].map((a, i) => (
                                <img key={a + i} src={`/avatars/${a}.png`} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-full bg-surface-3 shadow-soft sm:h-24 sm:w-24" />
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
}

function FinalCta() {
    return (
        <section className="mx-auto max-w-[1240px] px-6 pb-24">
            <div data-reveal className="reveal on-yellow relative grid items-center gap-10 overflow-hidden rounded-[36px] bg-[#FFC800] p-8 text-[#141417] sm:p-14 lg:grid-cols-[1.3fr_1fr]">
                <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-white/30 blur-3xl" aria-hidden />
                <div className="relative">
                    <h2 className="display text-[2.4rem] font-extrabold leading-[1.02] sm:text-[3.2rem]">Your next trip home costs less with company.</h2>
                    <p className="mt-4 max-w-lg text-lg font-medium text-[#141417]/75">Post where you&apos;re going, or grab a seat on someone else&apos;s ride. Works on your laptop and on iPhone with the same account.</p>
                    <div className="mt-8 flex flex-wrap gap-3">
                        <Link href="/rides" className="btn btn-lg bg-[#141417] text-[#FFC800] hover:bg-black">Find a ride <ArrowRight className="h-5 w-5" /></Link>
                        <Link href="/create" className="btn btn-lg bg-white/70 text-[#141417] hover:bg-white">Offer a ride</Link>
                    </div>
                </div>
                <div className="relative mx-auto w-[240px] rotate-[4deg] transition-transform duration-500 hover:rotate-0">
                    <Phone src="/app/dark.jpg" />
                </div>
            </div>
        </section>
    );
}
