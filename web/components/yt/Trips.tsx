'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useSWRConfig } from 'swr';
import { createPortal } from 'react-dom';
import useSWR from 'swr';
import { ArrowRight, BellRing, CarFront, Check, ChevronRight, Inbox as InboxIcon, MessageCircle, Plus, Send, Ticket, UsersRound, X } from 'lucide-react';
import Avatar from './Avatar';
import EmptyState from './EmptyState';
import RideDetail, { OtpCard } from './RideDetail';
import VehicleIcon from './VehicleIcon';
import { useToast } from './Toast';
import { confetti } from '@/lib/confetti';
import { api, countdownLabel, dayLabel, memberPrice, rupees, shortPlace, swrFetcher, timeLabel, type Ride, type RideRequest } from '@/lib/yt';

type Tab = 'hosting' | 'joined' | 'requests';
type TripsData = { hostedRides: Ride[]; myRequests: RideRequest[] };

const upcoming = (iso: string) => new Date(iso).getTime() > Date.now() - 6 * 3600_000;

export default function Trips() {
    const params = useSearchParams();
    const router = useRouter();
    const { data, isLoading, error, mutate } = useSWR<TripsData>('/api/my-rides', swrFetcher, { refreshInterval: 12000 });
    const tab = (params.get('tab') as Tab) || 'hosting';
    const [joinedSub, setJoinedSub] = useState<'riders' | 'mine'>('mine');
    const [reqSub, setReqSub] = useState<'received' | 'sent'>('received');
    const [openRide, setOpenRide] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const toast = useToast();
    const { mutate: globalMutate } = useSWRConfig();

    const setTab = (t: Tab) => router.replace(`/trips?tab=${t}`, { scroll: false });

    const hosted = useMemo(() => (data?.hostedRides ?? []).filter((r) => r.status !== 'CANCELLED' || upcoming(r.departureTime)), [data]);
    const hostedUpcoming = hosted.filter((r) => upcoming(r.departureTime) && r.status !== 'CANCELLED').sort((a, b) => +new Date(a.departureTime) - +new Date(b.departureTime));
    const hostedPast = hosted.filter((r) => !upcoming(r.departureTime) || r.status === 'CANCELLED');
    const myApproved = (data?.myRequests ?? []).filter((r) => r.status === 'APPROVED' && r.ride && r.ride.status !== 'CANCELLED');
    const mySent = (data?.myRequests ?? []).filter((r) => r.status === 'PENDING' && r.ride && upcoming(r.ride.departureTime));
    const myRiders = hostedUpcoming.flatMap((ride) => (ride.requests ?? []).filter((r) => r.status === 'APPROVED').map((r) => ({ ride, r })));
    const received = hostedUpcoming.flatMap((ride) => (ride.requests ?? []).filter((r) => r.status === 'PENDING').map((r) => ({ ride, r })));

    useEffect(() => {
        if (received.length > 0 && mySent.length === 0) setReqSub('received');
        else if (received.length === 0 && mySent.length > 0) setReqSub('sent');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [received.length, mySent.length]);

    const act = async (key: string, fn: () => Promise<unknown>, ok: string, body?: string) => {
        setBusy(key);
        try {
            await fn();
            toast.success(ok, body);
            await mutate();
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(null);
        }
    };

    const openChat = async (rideId: string) => {
        setBusy('chat' + rideId);
        try {
            const { conversationId } = await api<{ conversationId: string }>(`/api/rides/${rideId}/chat`, { method: 'POST' });
            await globalMutate('/api/conversations');
            router.push(`/inbox?c=${encodeURIComponent(conversationId)}`);
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="mx-auto w-full max-w-[1100px] px-5 pb-12 pt-6 lg:px-10 lg:pt-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <h1 className="display text-[2.2rem] font-extrabold">Trips</h1>
                <Link href="/create" className="btn btn-primary"><Plus className="h-4 w-4" /> Post a ride</Link>
            </div>

            <div className="seg mt-5 max-w-[520px]" role="tablist" aria-label="Trips">
                {([
                    ['hosting', 'Hosting', hostedUpcoming.length],
                    ['joined', 'Joined', myApproved.length + myRiders.length],
                    ['requests', 'Requests', received.length + mySent.length],
                ] as const).map(([id, label, n]) => (
                    <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
                        {label}{n > 0 && <span className={`ml-1.5 rounded-full px-1.5 text-xs ${id === 'requests' && received.length > 0 ? 'bg-bad text-white' : 'bg-surface-3'}`}>{n}</span>}
                    </button>
                ))}
            </div>

            {isLoading ? (
                <div className="mt-6 grid gap-4 md:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-44 !rounded-[24px]" />)}</div>
            ) : error ? (
                <div className="card mt-6 p-6 text-center text-ink-2">Couldn&apos;t load your trips. {(error as Error).message}</div>
            ) : (
                <div className="mt-6">
                    {tab === 'hosting' && (
                        hostedUpcoming.length === 0 && hostedPast.length === 0 ? (
                            <EmptyState icon={CarFront} title="You're not hosting yet" message="Post where you're heading and when. Riders request a seat, you approve, and the fare splits itself." action={<Link href="/create" className="btn btn-primary"><Plus className="h-4 w-4" /> Post a ride</Link>} />
                        ) : (
                            <>
                                <div className="grid gap-4 md:grid-cols-2">
                                    {hostedUpcoming.map((ride) => (
                                        <TicketCard key={ride.id} ride={ride} asMember onOpen={() => setOpenRide(ride.id)}>
                                            <HostSummary ride={ride} />
                                            <div className="mt-3 flex gap-2">
                                                <button className="btn btn-secondary btn-sm flex-1" onClick={() => openChat(ride.id)} disabled={busy === 'chat' + ride.id}><MessageCircle className="h-4 w-4" /> Ride chat</button>
                                                <button className="btn btn-ghost btn-sm" onClick={() => setOpenRide(ride.id)}>Manage <ChevronRight className="h-4 w-4" /></button>
                                            </div>
                                        </TicketCard>
                                    ))}
                                </div>
                                {hostedUpcoming.length === 0 && <p className="text-ink-2">No upcoming rides. <Link className="font-semibold text-brand" href="/create">Post one</Link>.</p>}
                                {hostedPast.length > 0 && (
                                    <details className="mt-8">
                                        <summary className="cursor-pointer text-sm font-semibold text-ink-2">Past and cancelled ({hostedPast.length})</summary>
                                        <div className="mt-4 grid gap-4 opacity-80 md:grid-cols-2">
                                            {hostedPast.slice(0, 20).map((ride) => <TicketCard key={ride.id} ride={ride} asMember onOpen={() => setOpenRide(ride.id)} />)}
                                        </div>
                                    </details>
                                )}
                            </>
                        )
                    )}

                    {tab === 'joined' && (
                        <>
                            <div className="seg seg-brand mb-5 max-w-[400px]" role="tablist" aria-label="Joined">
                                <button role="tab" aria-selected={joinedSub === 'mine'} onClick={() => setJoinedSub('mine')}>Rides I joined ({myApproved.length})</button>
                                <button role="tab" aria-selected={joinedSub === 'riders'} onClick={() => setJoinedSub('riders')}>My riders ({myRiders.length})</button>
                            </div>
                            {joinedSub === 'mine' ? (
                                myApproved.length === 0 ? (
                                    <EmptyState icon={Ticket} title="No confirmed rides yet" message="Rides you're confirmed on show up here with your boarding OTP and the ride chat. Pending requests are under Requests › Sent." action={<Link href="/rides" className="btn btn-primary">Find a ride</Link>} />
                                ) : (
                                    <div className="grid gap-4 md:grid-cols-2">
                                        {myApproved.map((req) => (
                                            <TicketCard key={req.id} ride={req.ride!} asMember onOpen={() => setOpenRide(req.ride!.id)}>
                                                {req.otp && <div className="mt-3"><OtpCard otp={req.otp} /></div>}
                                                <div className="mt-3 flex gap-2">
                                                    <button className="btn btn-primary btn-sm flex-1" onClick={() => openChat(req.ride!.id)} disabled={busy === 'chat' + req.ride!.id}><MessageCircle className="h-4 w-4" /> Ride chat</button>
                                                    <button className="btn btn-danger btn-sm" disabled={busy === 'leave' + req.id} onClick={() => act('leave' + req.id, () => api(`/api/requests/${req.id}`, { method: 'DELETE' }), 'You left the ride', 'The fare was re-split for everyone else.')}>Leave</button>
                                                </div>
                                            </TicketCard>
                                        ))}
                                    </div>
                                )
                            ) : myRiders.length === 0 ? (
                                <EmptyState icon={UsersRound} title="No riders yet" message="When you approve someone on a ride you host, they show up here — with their boarding OTP and a group chat." />
                            ) : (
                                <ul className="list-group">
                                    {myRiders.map(({ ride, r }) => (
                                        <li key={r.id} className="row">
                                            <Avatar seed={r.requester?.avatarSeed} name={r.requester?.name ?? r.userName} size={42} />
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate font-semibold">{r.requester?.name ?? r.userName ?? 'Rider'}</div>
                                                <div className="truncate text-sm text-ink-2">{shortPlace(ride.origin)} → {shortPlace(ride.destination)} · {dayLabel(new Date(ride.departureTime))}, {timeLabel(new Date(ride.departureTime))}</div>
                                            </div>
                                            {r.otp && (
                                                <span className="text-right">
                                                    <span className="block text-[10px] font-bold uppercase tracking-wide text-ink-3">OTP</span>
                                                    <span className="num text-lg font-extrabold">{r.otp}</span>
                                                </span>
                                            )}
                                            <button className="icon-btn" aria-label="Open ride chat" onClick={() => openChat(ride.id)}><MessageCircle className="h-5 w-5" /></button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </>
                    )}

                    {tab === 'requests' && (
                        <>
                            <div className="seg seg-brand mb-5 max-w-[400px]" role="tablist" aria-label="Requests">
                                <button role="tab" aria-selected={reqSub === 'received'} onClick={() => setReqSub('received')}>Received ({received.length})</button>
                                <button role="tab" aria-selected={reqSub === 'sent'} onClick={() => setReqSub('sent')}>Sent ({mySent.length})</button>
                            </div>
                            {reqSub === 'received' ? (
                                received.length === 0 ? (
                                    <EmptyState icon={InboxIcon} title="No requests to answer" message="When someone asks to join a ride you host, you'll approve or decline them here." />
                                ) : (
                                    <ul className="space-y-3">
                                        {received.map(({ ride, r }) => (
                                            <li key={r.id} className="card flex flex-wrap items-center gap-4 p-4">
                                                <Avatar seed={r.requester?.avatarSeed} name={r.requester?.name ?? r.userName} size={48} />
                                                <div className="min-w-0 flex-1">
                                                    <div className="font-semibold">{r.requester?.name ?? r.userName ?? 'Someone'} <span className="font-normal text-ink-2">wants {r.seats} seat{r.seats === 1 ? '' : 's'}</span></div>
                                                    <div className="truncate text-sm text-ink-2">
                                                        {[r.requester?.dept, r.requester?.year].filter(Boolean).join(' · ')}{r.requester?.dept ? ' · ' : ''}
                                                        {shortPlace(ride.origin)} → {shortPlace(ride.destination)}, {dayLabel(new Date(ride.departureTime))} {timeLabel(new Date(ride.departureTime))}
                                                    </div>
                                                </div>
                                                <div className="flex gap-2">
                                                    <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => act('d' + r.id, () => api(`/api/requests/${r.id}`, { method: 'POST', json: { status: 'REJECTED' } }), 'Request declined')}><X className="h-4 w-4" /> Decline</button>
                                                    <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => act('a' + r.id, async () => { await api(`/api/requests/${r.id}`, { method: 'POST', json: { status: 'APPROVED' } }); confetti(); }, 'Rider approved', 'They got their OTP and joined the ride chat.')}><Check className="h-4 w-4" /> Approve</button>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )
                            ) : mySent.length === 0 ? (
                                <EmptyState icon={Send} title="No pending requests" message="Requests you send wait here until the host answers. You can remind the host or withdraw." action={<Link href="/rides" className="btn btn-primary">Find a ride</Link>} />
                            ) : (
                                <div className="grid gap-4 md:grid-cols-2">
                                    {mySent.map((req) => (
                                        <TicketCard key={req.id} ride={req.ride!} onOpen={() => setOpenRide(req.ride!.id)}>
                                            <div className="mt-3 flex items-center gap-2 rounded-2xl bg-brand-wash p-3 text-sm font-semibold">
                                                <Send className="h-4 w-4 text-brand" /> Waiting for {req.ride?.host?.name?.split(' ')[0] ?? 'the host'} to approve {req.seats === 1 ? 'your seat' : `${req.seats} seats`}
                                            </div>
                                            <div className="mt-3 flex gap-2">
                                                <button className="btn btn-secondary btn-sm flex-1" disabled={busy === 'p' + req.id} onClick={() => act('p' + req.id, () => api(`/api/rides/${req.ride!.id}/ping`, { method: 'POST' }), 'Host reminded')}><BellRing className="h-4 w-4" /> Remind host</button>
                                                <button className="btn btn-ghost btn-sm" disabled={busy === 'w' + req.id} onClick={() => act('w' + req.id, () => api(`/api/requests/${req.id}`, { method: 'DELETE' }), 'Request withdrawn')}>Withdraw</button>
                                            </div>
                                        </TicketCard>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </div>
            )}

            {openRide && <Drawer onClose={() => { setOpenRide(null); mutate(); }}><RideDetail rideId={openRide} onClose={() => { setOpenRide(null); mutate(); }} /></Drawer>}
        </div>
    );
}

// A boarding-pass style card: route on top, perforation, then details.
function TicketCard({ ride, asMember = false, onOpen, children }: { ride: Ride; asMember?: boolean; onOpen: () => void; children?: React.ReactNode }) {
    const d = new Date(ride.departureTime);
    const price = asMember ? memberPrice(ride) : (ride.pricing?.viewerPrice ?? null);
    const cd = countdownLabel(d);
    return (
        <article className="card overflow-hidden">
            <button onClick={onOpen} className="block w-full p-4 text-left hover:bg-surface-2/60">
                <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-sm font-semibold text-ink-2">
                        <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand-fill text-on-brand"><VehicleIcon type={ride.vehicleType} className="h-[18px] w-[18px]" /></span>
                        {dayLabel(d)} · {timeLabel(d)}
                        {cd && <span className="text-brand">{cd}</span>}
                    </span>
                    {ride.status !== 'OPEN' ? <span className={`badge ${ride.status === 'CANCELLED' ? 'badge-bad' : ''}`}>{ride.status.toLowerCase()}</span> : <span className="num text-lg font-extrabold">{price !== null ? rupees(price) : ''}</span>}
                </div>
                <div className="mt-3 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold uppercase tracking-wide text-ink-3">From</div>
                        <div className="display truncate text-xl font-extrabold">{shortPlace(ride.origin)}</div>
                    </div>
                    <ArrowRight className="h-5 w-5 shrink-0 text-ink-3" />
                    <div className="min-w-0 flex-1 text-right">
                        <div className="text-xs font-semibold uppercase tracking-wide text-ink-3">To</div>
                        <div className="display truncate text-xl font-extrabold">{shortPlace(ride.destination)}</div>
                    </div>
                </div>
            </button>
            {children && (
                <>
                    <div className="relative mx-4 border-t-2 border-dashed border-line" aria-hidden>
                        <span className="absolute -left-7 -top-3 h-6 w-6 rounded-full bg-bg" />
                        <span className="absolute -right-7 -top-3 h-6 w-6 rounded-full bg-bg" />
                    </div>
                    <div className="p-4 pt-1">{children}</div>
                </>
            )}
        </article>
    );
}

function HostSummary({ ride }: { ride: Ride }) {
    const approved = (ride.requests ?? []).filter((r) => r.status === 'APPROVED');
    const pending = (ride.requests ?? []).filter((r) => r.status === 'PENDING');
    return (
        <div className="mt-3 flex items-center gap-3">
            <div className="flex -space-x-2">
                {approved.slice(0, 5).map((r) => <Avatar key={r.id} seed={r.requester?.avatarSeed} name={r.requester?.name ?? r.userName} size={30} className="ring-2 ring-surface" />)}
                {approved.length === 0 && <span className="text-sm text-ink-2">No riders yet</span>}
            </div>
            <span className="text-sm text-ink-2">{ride.seatsTaken}/{ride.seats} seats</span>
            {pending.length > 0 && <span className="badge badge-bad ml-auto">{pending.length} waiting</span>}
        </div>
    );
}

function Drawer({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"]:not([data-drawer])') && onClose();
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    if (typeof document === 'undefined') return null;
    return createPortal(
        <div className="fixed inset-0 z-[80] flex justify-end">
            <div className="animate-fade absolute inset-0 bg-black/35" onClick={onClose} />
            <div data-drawer role="dialog" aria-modal="true" aria-label="Ride details" className="animate-slide relative mt-10 flex h-[calc(100%-2.5rem)] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-float sm:m-3 sm:h-[calc(100%-1.5rem)] sm:w-[480px] sm:rounded-[28px]">
                {children}
            </div>
        </div>,
        document.body,
    );
}
