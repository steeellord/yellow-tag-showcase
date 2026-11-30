'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import useSWR from 'swr';
import { useUser } from '@clerk/nextjs';
import { BadgeCheck, Car, Flag, HeartHandshake, MapPinned, MessageCircleWarning, Phone, Share2, ShieldCheck, Siren, UserRoundCheck, Wallet } from 'lucide-react';
import Avatar from './Avatar';
import ReportDialog from './ReportDialog';
import { useToast } from './Toast';
import { useUserContext } from '@/components/UserProvider';
import { api, dayLabel, shortPlace, swrFetcher, timeLabel, type Ride, type RideRequest } from '@/lib/yt';

const TIPS = [
    { icon: UserRoundCheck, title: 'Check who you ride with', text: 'Open the host’s profile, look at their trust score and rides, and chat in the ride group before you leave.' },
    { icon: BadgeCheck, title: 'Use the boarding OTP', text: 'Every approved rider gets a 4-digit OTP. Share it with the host at pickup so both of you know it’s the right ride.' },
    { icon: MapPinned, title: 'Meet at public spots', text: 'Main Gate, Katpadi station entrance, well-lit pickup points. Avoid changing the pickup to somewhere unfamiliar.' },
    { icon: Share2, title: 'Share your trip', text: 'Send the route, time and vehicle number to a friend or family member before the ride starts.' },
    { icon: Wallet, title: 'Settle the fare in person', text: 'Yellow Tag never asks for payment. Split the fare the app shows, by UPI or cash, at the end of the trip.' },
    { icon: MessageCircleWarning, title: 'Report anything off', text: 'Harassment, no-shows, fake profiles — report it. Reports are private and reviewed by the Yellow Tag team.' },
];

export default function Safety() {
    const { isSignedIn } = useUser();
    const { user } = useUserContext();
    const toast = useToast();
    const { data } = useSWR<{ hostedRides: Ride[]; myRequests: RideRequest[] }>(isSignedIn ? '/api/my-rides' : null, swrFetcher);
    const [report, setReport] = useState<{ id: string; name: string | null } | null>(null);

    // People you've ridden with: hosts of rides you joined, riders on rides you host.
    const people = useMemo(() => {
        const map = new Map<string, { id: string; name: string | null; avatarSeed?: string | null; context: string }>();
        for (const r of data?.myRequests ?? []) {
            const h = r.ride?.host;
            if (h && r.status === 'APPROVED') map.set(h.id, { id: h.id, name: h.name, avatarSeed: h.avatarSeed, context: `Host · ${shortPlace(r.ride!.origin)} → ${shortPlace(r.ride!.destination)}` });
        }
        for (const ride of data?.hostedRides ?? []) {
            for (const r of ride.requests ?? []) {
                if (r.status === 'APPROVED' && r.requester) map.set(r.requester.id, { id: r.requester.id, name: r.requester.name, avatarSeed: r.requester.avatarSeed, context: `Rider · ${shortPlace(ride.origin)} → ${shortPlace(ride.destination)}` });
            }
        }
        map.delete(user?.id ?? '');
        return [...map.values()].slice(0, 12);
    }, [data, user]);

    const nextTrip = useMemo(() => {
        const now = Date.now() - 3600_000;
        const mine = [
            ...(data?.hostedRides ?? []).filter((r) => r.status === 'OPEN'),
            ...(data?.myRequests ?? []).filter((r) => r.status === 'APPROVED' && r.ride).map((r) => r.ride!),
        ].filter((r) => new Date(r.departureTime).getTime() > now);
        return mine.sort((a, b) => +new Date(a.departureTime) - +new Date(b.departureTime))[0] ?? null;
    }, [data]);

    const shareTrip = async () => {
        if (!nextTrip) return;
        const d = new Date(nextTrip.departureTime);
        const text = `I'm travelling with Yellow Tag: ${nextTrip.origin} → ${nextTrip.destination}, ${dayLabel(d)} at ${timeLabel(d)}${nextTrip.vehicleNumber ? `, vehicle ${nextTrip.vehicleNumber}` : ''}. ${window.location.origin}/ride/${nextTrip.id}`;
        try {
            if (navigator.share) await navigator.share({ title: 'My trip', text });
            else {
                await navigator.clipboard.writeText(text);
                toast.success('Trip details copied', 'Paste them to a friend or family member.');
            }
        } catch {
            /* cancelled */
        }
    };

    const sos = async () => {
        const send = async (location?: string) => {
            try {
                await api('/api/safety/alert', { method: 'POST', json: { location } });
            } catch {
                /* logged best-effort */
            }
        };
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (p) => send(`${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`),
                () => send(),
                { timeout: 5000 },
            );
        } else send();
        window.location.href = 'tel:112';
    };

    return (
        <div className="mx-auto w-full max-w-[1000px] px-5 pb-14 pt-6 lg:px-10 lg:pt-10">
            <div className="flex items-center gap-4">
                <span className="grid h-16 w-16 place-items-center rounded-[20px] bg-ok-wash text-ok"><ShieldCheck className="h-8 w-8" /></span>
                <div>
                    <h1 className="display text-[2.2rem] font-extrabold leading-tight">Safety Center</h1>
                    <p className="text-ink-2">Help, reporting and tips for riding with other students.</p>
                </div>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <button onClick={isSignedIn ? sos : () => (window.location.href = 'tel:112')} className="card flex items-center gap-4 p-5 text-left transition-transform hover:-translate-y-0.5">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-bad text-white"><Siren className="h-6 w-6" /></span>
                    <span><span className="block font-bold">Call emergency</span><span className="text-sm text-ink-2">112 · police, fire, ambulance</span></span>
                </button>
                <button onClick={shareTrip} disabled={!nextTrip} className="card flex items-center gap-4 p-5 text-left transition-transform hover:-translate-y-0.5 disabled:opacity-60 disabled:hover:translate-y-0">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-info text-white"><Share2 className="h-6 w-6" /></span>
                    <span><span className="block font-bold">Share my trip</span><span className="text-sm text-ink-2">{nextTrip ? `${shortPlace(nextTrip.origin)} → ${shortPlace(nextTrip.destination)}` : 'No upcoming trip'}</span></span>
                </button>
                <a href="tel:181" className="card flex items-center gap-4 p-5 transition-transform hover:-translate-y-0.5">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#d946ef] text-white"><HeartHandshake className="h-6 w-6" /></span>
                    <span><span className="block font-bold">Women helpline</span><span className="text-sm text-ink-2">181 · 24×7</span></span>
                </a>
            </div>

            <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1fr]">
                <section>
                    <h2 className="mb-2 px-1 text-sm font-semibold text-ink-2">Report someone</h2>
                    <div className="list-group">
                        {!isSignedIn ? (
                            <div className="row text-sm text-ink-2"><Link href="/sign-in" className="font-semibold text-brand">Sign in</Link> to see people you rode with.</div>
                        ) : people.length === 0 ? (
                            <div className="row text-sm text-ink-2"><Car className="h-4 w-4" /> People you ride with will appear here so you can report them.</div>
                        ) : (
                            people.map((p) => (
                                <div key={p.id} className="row">
                                    <Avatar seed={p.avatarSeed} name={p.name} size={36} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate font-semibold">{p.name ?? 'Rider'}</span>
                                        <span className="block truncate text-xs text-ink-3">{p.context}</span>
                                    </span>
                                    <button className="btn btn-danger btn-sm" onClick={() => setReport({ id: p.id, name: p.name })}><Flag className="h-3.5 w-3.5" /> Report</button>
                                </div>
                            ))
                        )}
                    </div>
                    <p className="mt-2 px-1 text-xs text-ink-3">Reports go to the Yellow Tag team. The person isn&apos;t told who reported them. If you&apos;re in danger, call 112 first.</p>

                    <h2 className="mb-2 mt-6 px-1 text-sm font-semibold text-ink-2">Other numbers</h2>
                    <div className="list-group">
                        {[['Police', '100'], ['Ambulance', '108'], ['Cyber crime', '1930']].map(([n, num]) => (
                            <a key={num} href={`tel:${num}`} className="row">
                                <Phone className="h-4 w-4 text-ink-2" />
                                <span className="flex-1 font-medium">{n}</span>
                                <span className="num font-bold">{num}</span>
                            </a>
                        ))}
                    </div>
                </section>

                <section>
                    <h2 className="mb-2 px-1 text-sm font-semibold text-ink-2">Ride smart</h2>
                    <div className="space-y-2.5">
                        {TIPS.map((t) => (
                            <div key={t.title} className="card flex gap-4 p-4">
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-wash text-brand"><t.icon className="h-5 w-5" /></span>
                                <div>
                                    <div className="font-semibold">{t.title}</div>
                                    <p className="text-sm text-ink-2">{t.text}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            </div>
            <ReportDialog open={!!report} onClose={() => setReport(null)} user={report} />
        </div>
    );
}
