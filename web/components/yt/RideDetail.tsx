'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useUser } from '@clerk/nextjs';
import {
    ArrowRight, BadgeCheck, Ban, BellRing, CalendarClock, Check, Copy, Flag, MapPinned, MessageCircle, MoreHorizontal,
    Pencil, Phone, Snowflake, StickyNote, Ticket, Trash2, UserRound, Users, X, Minus, Plus, Share2, Clock,
} from 'lucide-react';
import Avatar from './Avatar';
import VehicleIcon from './VehicleIcon';
import Dialog from './Dialog';
import ConfirmDialog from './ConfirmDialog';
import ReportDialog from './ReportDialog';
import { useToast } from './Toast';
import { useUserContext } from '@/components/UserProvider';
import { playSound } from '@/lib/sound';
import { confetti } from '@/lib/confetti';
import {
    api, blockUser, countdownLabel, dayLabel, kmLabel, memberPrice, rideKm, rupees, seatsLeft, shortPlace, swrFetcher,
    timeLabel, vehicleTitle, viewerPrice, type Ride, type RideRequest,
} from '@/lib/yt';

type RideResponse = { ride: Ride; isGuest: boolean };

export default function RideDetail({ rideId, color = '#FFC800', onClose }: { rideId: string; color?: string; onClose?: () => void }) {
    const { data, error, isLoading, mutate } = useSWR<RideResponse>(`/api/rides/${rideId}`, swrFetcher, { refreshInterval: 12000 });
    const { user } = useUserContext();
    const { isSignedIn } = useUser();
    const router = useRouter();
    const { mutate: globalMutate } = useSWRConfig();
    const toast = useToast();
    const [seats, setSeats] = useState(1);
    const [busy, setBusy] = useState<string | null>(null);
    const [menu, setMenu] = useState(false);
    const [report, setReport] = useState<{ id: string; name?: string | null } | null>(null);
    const [confirm, setConfirm] = useState<null | 'cancel' | 'leave' | 'withdraw'>(null);
    const [editing, setEditing] = useState(false);

    const ride = data?.ride;
    const isHost = !!ride && !!user && ride.hostId === user.id;
    const myRequest: RideRequest | undefined = useMemo(
        () => ride?.requests?.find((r) => r.requesterId === user?.id || r.requester?.id === user?.id),
        [ride, user],
    );
    const approved = useMemo(() => (ride?.requests ?? []).filter((r) => r.status === 'APPROVED'), [ride]);
    const pending = useMemo(() => (ride?.requests ?? []).filter((r) => r.status === 'PENDING'), [ride]);

    const refreshAll = async () => {
        await Promise.all([mutate(), globalMutate('/api/my-rides'), globalMutate('/api/rides'), globalMutate('/api/conversations')]);
    };

    const run = async (key: string, fn: () => Promise<unknown>, ok?: string, okBody?: string) => {
        setBusy(key);
        try {
            await fn();
            if (ok) toast.success(ok, okBody);
            await refreshAll();
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(null);
        }
    };

    const openChat = async () => {
        setBusy('chat');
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

    const share = async () => {
        const url = `${window.location.origin}/ride/${rideId}`;
        try {
            if (navigator.share) await navigator.share({ title: 'Yellow Tag ride', url });
            else {
                await navigator.clipboard.writeText(url);
                toast.success('Link copied');
            }
        } catch {
            /* cancelled */
        }
    };

    if (error) {
        return (
            <Shell onClose={onClose}>
                <div className="p-8 text-center text-ink-2">{(error as Error).message === 'Ride not found' ? 'This ride no longer exists.' : 'Could not load this ride.'}</div>
            </Shell>
        );
    }
    if (isLoading || !ride) {
        return (
            <Shell onClose={onClose}>
                <div className="space-y-4 p-5" aria-busy>
                    <div className="skeleton h-7 w-3/4" />
                    <div className="skeleton h-4 w-1/2" />
                    <div className="skeleton h-28 w-full !rounded-[22px]" />
                    <div className="skeleton h-40 w-full !rounded-[22px]" />
                </div>
            </Shell>
        );
    }

    const d = new Date(ride.departureTime);
    const departed = d.getTime() <= Date.now();
    const left = seatsLeft(ride);
    const memberView = isHost || myRequest?.status === 'APPROVED';
    const price = memberView ? memberPrice(ride) : viewerPrice(ride);
    const total = ride.pricing?.totalTripCost ?? ride.totalTripCost ?? null;
    const splitBetween = (ride.pricing?.memberCount ?? 1 + ride.seatsTaken) + (memberView ? 0 : 1);
    const fullCount = ride.seats + 1;
    const status = ride.status;
    const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${ride.originLat},${ride.originLng}&destination=${ride.destLat},${ride.destLng}&travelmode=driving`;
    const countdown = countdownLabel(d);
    const host = ride.host;

    return (
        <Shell
            onClose={onClose}
            actions={
                <>
                    <button className="icon-btn" onClick={share} aria-label="Share ride"><Share2 className="h-[18px] w-[18px]" /></button>
                    {isSignedIn && !isHost && host && (
                        <div className="relative">
                            <button className="icon-btn" aria-label="More options" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><MoreHorizontal className="h-5 w-5" /></button>
                            {menu && (
                                <div className="animate-fade absolute right-0 top-11 z-20 w-56 overflow-hidden rounded-2xl border border-line bg-surface p-1 shadow-float" role="menu" onMouseLeave={() => setMenu(false)}>
                                    <button role="menuitem" className="row !min-h-0 rounded-xl !py-2.5 text-sm" onClick={() => { setMenu(false); setReport({ id: host.id, name: host.name }); }}>
                                        <Flag className="h-4 w-4 text-bad" /> Report {host.name?.split(' ')[0] ?? 'host'}
                                    </button>
                                    <button role="menuitem" className="row !min-h-0 rounded-xl !py-2.5 text-sm text-bad" onClick={() => { setMenu(false); blockUser({ id: host.id, name: host.name || 'User' }); toast.success(`${host.name || 'User'} blocked`); onClose?.(); }}>
                                        <Ban className="h-4 w-4" /> Block {host.name?.split(' ')[0] ?? 'host'}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </>
            }
            footer={
                <Footer
                    {...{ ride, isHost, isSignedIn: !!isSignedIn, myRequest, left, departed, seats, setSeats, busy }}
                    onRequest={() => run('join', async () => {
                        await api(`/api/rides/${rideId}/join`, { method: 'POST', json: { seats } });
                        playSound('success');
                    }, 'Request sent', `${host?.name?.split(' ')[0] ?? 'The host'} will get a notification to approve you.`)}
                    onChat={openChat}
                    onEdit={() => setEditing(true)}
                    onCancel={() => setConfirm('cancel')}
                    onLeave={() => setConfirm('leave')}
                    onWithdraw={() => setConfirm('withdraw')}
                    onRemind={() => run('ping', () => api(`/api/rides/${rideId}/ping`, { method: 'POST' }), 'Host reminded', 'We nudged them about your request.')}
                />
            }
        >
            <div className="space-y-5 px-5 pb-6">
                {/* Title */}
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        {status !== 'OPEN' && <span className={`badge ${status === 'CANCELLED' ? 'badge-bad' : ''}`}>{status === 'FULL' ? 'Closed to new riders' : status[0] + status.slice(1).toLowerCase()}</span>}
                        {isHost && <span className="badge badge-brand">You&apos;re hosting</span>}
                        {myRequest?.status === 'APPROVED' && <span className="badge badge-ok">You&apos;re in</span>}
                        {myRequest?.status === 'PENDING' && <span className="badge badge-brand">Request sent</span>}
                    </div>
                    <h2 className="display mt-2 flex flex-wrap items-center gap-x-2 text-[1.6rem] font-extrabold leading-tight">
                        {shortPlace(ride.origin)} <ArrowRight className="h-6 w-6 text-ink-3" aria-label="to" /> {shortPlace(ride.destination)}
                    </h2>
                    <p className="mt-1 flex items-center gap-1.5 text-ink-2">
                        <CalendarClock className="h-4 w-4" />
                        {dayLabel(d)}, {timeLabel(d)}
                        {countdown && <span className="font-semibold text-brand">· {countdown}</span>}
                    </p>
                </div>

                {/* Price */}
                <div className="relative overflow-hidden rounded-[22px] p-5 text-on-brand" style={{ background: `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 70%, #ffffff))` }}>
                    <div className="flex items-end justify-between gap-4">
                        <div>
                            <div className="text-sm font-semibold opacity-75">{memberView ? 'Your share' : 'If you join'}</div>
                            <div className="num text-[2.6rem] font-extrabold leading-none">{price !== null ? rupees(price) : 'Not set'}</div>
                        </div>
                        <div className="text-right text-sm font-semibold opacity-80">
                            {total ? <>{rupees(total)} total<br />split between {splitBetween}</> : 'The host will share the cost'}
                        </div>
                    </div>
                    {total ? (
                        <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
                            <div className="rounded-2xl bg-white/45 px-3 py-2">
                                <div className="opacity-70">Next rider joins</div>
                                <div className="num text-lg font-bold">{rupees(total / (ride.seatsTaken + 2))} each</div>
                            </div>
                            <div className="rounded-2xl bg-white/45 px-3 py-2">
                                <div className="opacity-70">When full ({fullCount})</div>
                                <div className="num text-lg font-bold">{rupees(total / fullCount)} each</div>
                            </div>
                        </div>
                    ) : null}
                </div>

                {/* OTP for approved riders */}
                {myRequest?.status === 'APPROVED' && myRequest.otp && <OtpCard otp={myRequest.otp} />}

                {/* Route */}
                <div className="inset p-4">
                    <div className="flex gap-3">
                        <div className="flex flex-col items-center py-1" aria-hidden>
                            <span className="h-3.5 w-3.5 rounded-full border-[3px]" style={{ borderColor: color }} />
                            <span className="my-1 w-0 flex-1 border-l-2 border-dotted" style={{ borderColor: color }} />
                            <span className="h-3.5 w-3.5 rounded-full" style={{ background: color }} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-4">
                            <div>
                                <div className="text-xs font-semibold uppercase tracking-wide text-ink-3">Pickup</div>
                                <div className="font-semibold">{ride.origin}</div>
                            </div>
                            <div>
                                <div className="text-xs font-semibold uppercase tracking-wide text-ink-3">Drop</div>
                                <div className="font-semibold">{ride.destination}</div>
                            </div>
                        </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-sm">
                        <span className="text-ink-2">About {kmLabel(rideKm(ride))} by road</span>
                        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline">
                            <MapPinned className="h-4 w-4" /> Directions
                        </a>
                    </div>
                </div>

                {/* Facts */}
                <div className="grid grid-cols-2 gap-2.5">
                    <Fact icon={<VehicleIcon type={ride.vehicleType} className="h-5 w-5" />} label="Vehicle" value={[vehicleTitle(ride.vehicleType), ride.vehicleModel].filter(Boolean).join(' · ')} />
                    <Fact icon={<Users className="h-5 w-5" />} label="Seats" value={left === 0 ? 'Full' : `${left} of ${ride.seats} left`} extra={<SeatDots total={ride.seats} taken={ride.seatsTaken} color={color} />} />
                    {ride.ac && <Fact icon={<Snowflake className="h-5 w-5" />} label="Comfort" value="AC" />}
                    {ride.genderPref === 'SAME_GENDER' && <Fact icon={<UserRound className="h-5 w-5" />} label="Riders" value={host?.gender === 'FEMALE' ? 'Women only' : host?.gender === 'MALE' ? 'Men only' : 'Same gender'} />}
                    {memberView && ride.vehicleNumber && <Fact icon={<Ticket className="h-5 w-5" />} label="Number plate" value={ride.vehicleNumber} />}
                </div>
                {ride.notes && ride.notes !== 'Test ride' && (
                    <div className="flex gap-3 rounded-[18px] border border-line p-4">
                        <StickyNote className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
                        <p className="whitespace-pre-wrap break-words text-[0.95rem]">{ride.notes}</p>
                    </div>
                )}

                {/* Host */}
                {host && (
                    <div>
                        <h3 className="mb-2 text-sm font-semibold text-ink-2">Host</h3>
                        <Link href={`/profile/${host.id}`} className="card flex items-center gap-3 p-3.5 hover:shadow-card">
                            <Avatar seed={host.avatarSeed} name={host.name} size={48} />
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 font-semibold">
                                    <span className="truncate">{host.name ?? 'Host'}</span>
                                    {(host.isStudent || (host.trustScore ?? 0) >= 90) && <BadgeCheck className="h-[18px] w-[18px] text-brand" aria-label="Verified" />}
                                </div>
                                <div className="truncate text-sm text-ink-2">{[host.dept, host.year].filter(Boolean).join(' · ') || 'VIT Vellore'}</div>
                            </div>
                            {typeof host.trustScore === 'number' && (
                                <div className="text-right">
                                    <div className="num text-lg font-bold">{host.trustScore}</div>
                                    <div className="text-xs text-ink-3">trust</div>
                                </div>
                            )}
                        </Link>
                        {memberView && !isHost && ride.contactNumber && (
                            <a href={`tel:+91${ride.contactNumber}`} className="btn btn-secondary mt-2 w-full"><Phone className="h-4 w-4" /> Call host · {ride.contactNumber}</a>
                        )}
                    </div>
                )}

                {/* Riders */}
                {(approved.length > 0 || (isHost && pending.length > 0)) && (
                    <div>
                        <h3 className="mb-2 text-sm font-semibold text-ink-2">Riders</h3>
                        <ul className="list-group">
                            {(isHost ? [...pending, ...approved] : approved).map((r) => (
                                <li key={r.id} className="row">
                                    <Avatar seed={r.requester?.avatarSeed} name={r.requester?.name ?? r.userName} size={38} />
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate font-semibold">{r.requester?.name ?? r.userName ?? 'Rider'}{r.requester?.id === user?.id ? ' (you)' : ''}</div>
                                        <div className="text-sm text-ink-2">
                                            {r.seats} seat{r.seats === 1 ? '' : 's'}
                                            {r.status === 'PENDING' ? ' · waiting for you' : r.isBoarded ? ' · boarded' : ''}
                                        </div>
                                    </div>
                                    {isHost && r.status === 'PENDING' ? (
                                        <div className="flex gap-1.5">
                                            <button className="btn btn-sm btn-ghost !px-2.5" disabled={!!busy} aria-label={`Decline ${r.requester?.name ?? 'rider'}`} onClick={() => run('dec' + r.id, () => api(`/api/requests/${r.id}`, { method: 'POST', json: { status: 'REJECTED' } }), 'Request declined')}><X className="h-4 w-4" /></button>
                                            <button className="btn btn-sm btn-primary" disabled={!!busy} onClick={() => run('app' + r.id, async () => { await api(`/api/requests/${r.id}`, { method: 'POST', json: { status: 'APPROVED' } }); confetti(); }, 'Rider approved', 'They joined the ride chat.')}><Check className="h-4 w-4" /> Approve</button>
                                        </div>
                                    ) : isHost && r.otp ? (
                                        <span className="badge badge-brand num !h-7 !text-sm">OTP {r.otp}</span>
                                    ) : null}
                                    {isHost && r.status === 'APPROVED' && r.requester && (
                                        <button className="icon-btn" aria-label={`Report ${r.requester.name ?? 'rider'}`} onClick={() => setReport({ id: r.requester!.id, name: r.requester!.name })}><Flag className="h-4 w-4" /></button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>

            <ReportDialog open={!!report} onClose={() => setReport(null)} user={report} rideId={ride.id} />
            <ConfirmDialog
                open={confirm === 'cancel'}
                onClose={() => setConfirm(null)}
                title="Cancel this ride?"
                message="Everyone on it gets a notification and a notice in the ride chat. This can't be undone."
                confirmText="Cancel ride"
                danger
                busy={busy === 'cancel'}
                onConfirm={() => run('cancel', () => api(`/api/rides/${rideId}`, { method: 'DELETE' }), 'Ride cancelled').then(() => setConfirm(null))}
            />
            <ConfirmDialog
                open={confirm === 'leave' || confirm === 'withdraw'}
                onClose={() => setConfirm(null)}
                title={confirm === 'leave' ? 'Leave this ride?' : 'Withdraw your request?'}
                message={confirm === 'leave' ? 'Your seat is freed and the fare is re-split for everyone else. The host and riders are told in the ride chat.' : 'The host will no longer see your request.'}
                confirmText={confirm === 'leave' ? 'Leave ride' : 'Withdraw'}
                danger
                busy={busy === 'leave'}
                onConfirm={() => myRequest && run('leave', () => api(`/api/requests/${myRequest.id}`, { method: 'DELETE' }), confirm === 'leave' ? 'You left the ride' : 'Request withdrawn').then(() => setConfirm(null))}
            />
            {editing && <EditRideDialog ride={ride} onClose={() => setEditing(false)} onSaved={refreshAll} />}
        </Shell>
    );
}

function Shell({ children, onClose, actions, footer }: { children: React.ReactNode; onClose?: () => void; actions?: React.ReactNode; footer?: React.ReactNode }) {
    return (
        <div className="flex h-full min-h-0 flex-col">
            <div className="flex items-center justify-between px-3 pt-3">
                {onClose ? (
                    <button className="icon-btn bg-surface-3" onClick={onClose} aria-label="Close ride details"><X className="h-[18px] w-[18px]" /></button>
                ) : <span />}
                <div className="flex items-center gap-1">{actions}</div>
            </div>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto pt-1">{children}</div>
            {footer && <div className="border-t border-line bg-surface/90 p-4 backdrop-blur">{footer}</div>}
        </div>
    );
}

function Fact({ icon, label, value, extra }: { icon: React.ReactNode; label: string; value: string; extra?: React.ReactNode }) {
    return (
        <div className="rounded-[18px] border border-line p-3.5">
            <div className="flex items-center gap-2 text-ink-3">{icon}<span className="text-xs font-semibold uppercase tracking-wide">{label}</span></div>
            <div className="mt-1.5 font-semibold">{value}</div>
            {extra}
        </div>
    );
}

function SeatDots({ total, taken, color }: { total: number; taken: number; color: string }) {
    return (
        <div className="mt-2 flex gap-1" aria-hidden>
            {Array.from({ length: total }, (_, i) => (
                <span key={i} className="h-2 flex-1 rounded-full transition-colors duration-500" style={{ background: i < taken ? color : 'var(--surface-3)' }} />
            ))}
        </div>
    );
}

export function OtpCard({ otp }: { otp: string }) {
    const toast = useToast();
    return (
        <div className="animate-pop flex items-center gap-4 rounded-[22px] border-2 border-dashed border-brand-fill bg-brand-wash p-4">
            <Ticket className="h-8 w-8 shrink-0 text-brand" />
            <div className="flex-1">
                <div className="text-sm font-semibold text-ink-2">Boarding OTP — show it to the host</div>
                <div className="num text-[2rem] font-extrabold tracking-[0.3em]">{otp}</div>
            </div>
            <button className="icon-btn" aria-label="Copy OTP" onClick={() => navigator.clipboard.writeText(otp).then(() => toast.success('OTP copied'))}><Copy className="h-4 w-4" /></button>
        </div>
    );
}

function Footer({
    ride, isHost, isSignedIn, myRequest, left, departed, seats, setSeats, busy,
    onRequest, onChat, onEdit, onCancel, onLeave, onWithdraw, onRemind,
}: {
    ride: Ride; isHost: boolean; isSignedIn: boolean; myRequest?: RideRequest; left: number; departed: boolean;
    seats: number; setSeats: (n: number) => void; busy: string | null;
    onRequest: () => void; onChat: () => void; onEdit: () => void; onCancel: () => void; onLeave: () => void; onWithdraw: () => void; onRemind: () => void;
}) {
    const closed = ride.status !== 'OPEN' && ride.status !== 'FULL';
    if (isHost) {
        return (
            <div className="flex gap-2">
                <button className="btn btn-primary flex-1" onClick={onChat} disabled={busy === 'chat' || ride.status === 'CANCELLED'}><MessageCircle className="h-4 w-4" /> Ride chat</button>
                {ride.status === 'OPEN' && !departed && (
                    <>
                        <button className="btn btn-secondary" onClick={onEdit}><Pencil className="h-4 w-4" /> Edit</button>
                        <button className="btn btn-danger" onClick={onCancel} aria-label="Cancel ride"><Trash2 className="h-4 w-4" /></button>
                    </>
                )}
            </div>
        );
    }
    if (!isSignedIn) {
        return <Link href={`/sign-in?redirect_url=/ride/${ride.id}`} className="btn btn-primary btn-lg w-full">Sign in to request a seat</Link>;
    }
    if (myRequest?.status === 'APPROVED') {
        return (
            <div className="flex gap-2">
                <button className="btn btn-primary flex-1" onClick={onChat} disabled={busy === 'chat'}><MessageCircle className="h-4 w-4" /> Open ride chat</button>
                {!departed && <button className="btn btn-danger" onClick={onLeave}>Leave</button>}
            </div>
        );
    }
    if (myRequest?.status === 'PENDING') {
        return (
            <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm text-ink-2"><Clock className="h-4 w-4 text-brand" /> Waiting for the host to approve your {myRequest.seats === 1 ? 'seat' : `${myRequest.seats} seats`}.</div>
                <div className="flex gap-2">
                    <button className="btn btn-secondary flex-1" onClick={onRemind} disabled={busy === 'ping'}><BellRing className="h-4 w-4" /> Remind host</button>
                    <button className="btn btn-ghost" onClick={onWithdraw}>Withdraw</button>
                </div>
            </div>
        );
    }
    if (myRequest?.status === 'REJECTED') {
        return <div className="rounded-2xl bg-surface-2 p-3 text-center text-sm text-ink-2">The host couldn&apos;t take you on this one. Try another ride on the map.</div>;
    }
    if (closed || departed || left === 0 || ride.status === 'FULL') {
        return <button className="btn btn-secondary btn-lg w-full" disabled>{departed ? 'This ride has left' : closed ? 'Ride closed' : 'Ride is full'}</button>;
    }
    const max = Math.min(left, 6);
    return (
        <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-full bg-surface-3 p-1" role="group" aria-label="Seats">
                <button className="icon-btn !h-9 !w-9 bg-surface" onClick={() => setSeats(Math.max(1, seats - 1))} disabled={seats <= 1} aria-label="One seat fewer"><Minus className="h-4 w-4" /></button>
                <span className="num w-14 text-center font-bold" aria-live="polite">{seats} seat{seats === 1 ? '' : 's'}</span>
                <button className="icon-btn !h-9 !w-9 bg-surface" onClick={() => setSeats(Math.min(max, seats + 1))} disabled={seats >= max} aria-label="One seat more"><Plus className="h-4 w-4" /></button>
            </div>
            <button className="btn btn-primary btn-lg flex-1" onClick={onRequest} disabled={busy === 'join'}>{busy === 'join' ? 'Sending…' : 'Request seat'}</button>
        </div>
    );
}

function EditRideDialog({ ride, onClose, onSaved }: { ride: Ride; onClose: () => void; onSaved: () => Promise<unknown> }) {
    const toast = useToast();
    const toLocal = (iso: string) => {
        const d = new Date(iso);
        const off = d.getTimezoneOffset();
        return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
    };
    const [time, setTime] = useState(toLocal(ride.departureTime));
    const [seats, setSeats] = useState(ride.seats);
    const [cost, setCost] = useState(String(ride.totalTripCost ?? ''));
    const [notes, setNotes] = useState(ride.notes ?? '');
    const [busy, setBusy] = useState(false);
    const save = async () => {
        setBusy(true);
        try {
            await api(`/api/rides/${ride.id}`, {
                method: 'PATCH',
                json: { departureTime: new Date(time).toISOString(), seats, totalTripCost: Number(cost) || 0, notes: notes.trim() || null },
            });
            toast.success('Ride updated', 'Riders were told in the ride chat.');
            await onSaved();
            onClose();
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    return (
        <Dialog open onClose={onClose} title="Edit ride" footer={<button className="btn btn-primary w-full" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>}>
            <div className="space-y-4">
                <div>
                    <label className="label" htmlFor="edit-time">Departure</label>
                    <input id="edit-time" type="datetime-local" className="field" value={time} onChange={(e) => setTime(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className="label" htmlFor="edit-seats">Seats for riders</label>
                        <input id="edit-seats" type="number" min={Math.max(1, ride.seatsTaken)} max={6} className="field" value={seats} onChange={(e) => setSeats(Number(e.target.value))} />
                    </div>
                    <div>
                        <label className="label" htmlFor="edit-cost">Total trip cost (₹)</label>
                        <input id="edit-cost" inputMode="numeric" className="field" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^0-9]/g, ''))} />
                    </div>
                </div>
                <div>
                    <label className="label" htmlFor="edit-notes">Notes</label>
                    <textarea id="edit-notes" className="field" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
            </div>
        </Dialog>
    );
}
