'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import {
    AlertTriangle, Ban, CarFront, CheckCircle2, Crown, Flag, LayoutDashboard, LogOut, Megaphone, MessagesSquare, RefreshCw, Search, Settings2, Trash2, Users, Lock,
} from 'lucide-react';
import Avatar from './Avatar';
import ConfirmDialog from './ConfirmDialog';
import { Toggle } from './PostRide';
import { useToast } from './Toast';
import { api, dayLabel, relativeLabel, rupees, shortPlace, swrFetcher, timeLabel } from '@/lib/yt';

type Tab = 'overview' | 'users' | 'rides' | 'reports' | 'system' | 'broadcast';
type Stats = { totalUsers: number; bannedUsers: number; activeRides: number; completedRides: number; totalRides?: number; pendingRequests?: number; totalReports: number; totalMessages: number };
type AdminUser = { id: string; name: string | null; email: string; role: string; isBanned: boolean; isProfileComplete: boolean; trustScore: number; avatarSeed: string | null; createdAt: string; dept?: string | null };
type AdminRide = { id: string; origin: string; destination: string; departureTime: string; status: string; seats: number; seatsTaken: number; totalTripCost: number | null; host?: { id: string; name: string | null; email: string } };
type Report = { id: string; reason: string; createdAt: string; reporter: { id: string; name: string | null; email: string | null }; reportedUser: { id: string; name: string | null; email: string } | null };

const TABS: { id: Tab; label: string; icon: typeof Users }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'rides', label: 'Rides', icon: CarFront },
    { id: 'reports', label: 'Reports', icon: Flag },
    { id: 'system', label: 'System', icon: Settings2 },
    { id: 'broadcast', label: 'Broadcast', icon: Megaphone },
];

export default function AdminConsole({ master }: { master: boolean }) {
    const [tab, setTab] = useState<Tab>('overview');
    return (
        <div className="mx-auto w-full max-w-[1200px] px-5 pb-14 pt-6 lg:px-10 lg:pt-10">
            <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-fill text-on-brand"><Crown className="h-6 w-6" /></span>
                <div>
                    <h1 className="display text-[2rem] font-extrabold leading-tight">Admin console</h1>
                    <p className="text-sm text-ink-2">{master ? 'Master admin' : 'Admin'} · everything here is logged and checked on the server</p>
                </div>
            </div>
            <div className="no-scrollbar mt-6 flex gap-2 overflow-x-auto" role="tablist" aria-label="Admin sections">
                {TABS.map((t) => (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} className="chip" data-selected={tab === t.id} onClick={() => setTab(t.id)}>
                        <t.icon className="h-4 w-4" /> {t.label}
                    </button>
                ))}
            </div>
            <div className="mt-6">
                {tab === 'overview' && <Overview onGo={setTab} />}
                {tab === 'users' && <UsersTab />}
                {tab === 'rides' && <RidesTab />}
                {tab === 'reports' && <ReportsTab />}
                {tab === 'system' && <SystemTab />}
                {tab === 'broadcast' && <BroadcastTab master={master} />}
            </div>
        </div>
    );
}

function Overview({ onGo }: { onGo: (t: Tab) => void }) {
    const { data, mutate, isLoading } = useSWR<{ stats: Stats }>('/api/admin/stats', swrFetcher, { refreshInterval: 30000 });
    const s = data?.stats;
    const tiles: [string, number | undefined, typeof Users, Tab][] = [
        ['Users', s?.totalUsers, Users, 'users'],
        ['Open rides', s?.activeRides, CarFront, 'rides'],
        ['Completed rides', s?.completedRides, CheckCircle2, 'rides'],
        ['Pending requests', s?.pendingRequests, RefreshCw, 'rides'],
        ['Reports', s?.totalReports, Flag, 'reports'],
        ['Banned', s?.bannedUsers, Ban, 'users'],
        ['Messages', s?.totalMessages, MessagesSquare, 'overview'],
        ['All rides', s?.totalRides, CarFront, 'rides'],
    ];
    return (
        <>
            <div className="flex justify-end"><button className="btn btn-ghost btn-sm" onClick={() => mutate()}><RefreshCw className="h-4 w-4" /> Refresh</button></div>
            <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
                {tiles.map(([label, n, Icon, go]) => (
                    <button key={label} onClick={() => onGo(go)} className="card p-5 text-left transition-transform hover:-translate-y-0.5">
                        <Icon className="h-5 w-5 text-brand" />
                        <div className="num mt-3 text-3xl font-extrabold">{isLoading ? '—' : (n ?? 0).toLocaleString('en-IN')}</div>
                        <div className="text-sm text-ink-2">{label}</div>
                    </button>
                ))}
            </div>
        </>
    );
}

function UsersTab() {
    const [q, setQ] = useState('');
    const [filter, setFilter] = useState<'ALL' | 'BANNED' | 'VERIFIED'>('ALL');
    const key = `/api/admin/users?q=${encodeURIComponent(q)}&filter=${filter}`;
    const { data, isLoading, mutate } = useSWR<{ users: AdminUser[] }>(key, swrFetcher, { keepPreviousData: true });
    const toast = useToast();
    const [confirm, setConfirm] = useState<AdminUser | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    const act = async (u: AdminUser, action: string, value?: boolean) => {
        setBusy(u.id + action);
        try {
            await api(`/api/admin/users/${u.id}/actions`, { method: 'POST', json: { action, value } });
            toast.success('Done', `${action.replace('_', ' ').toLowerCase()} · ${u.name ?? u.email}`);
            await mutate();
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(null);
        }
    };

    return (
        <>
            <div className="flex flex-wrap gap-3">
                <label className="relative min-w-[240px] flex-1">
                    <span className="sr-only">Search users</span>
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
                    <input className="field pl-10" placeholder="Name, email, reg. number, phone" value={q} onChange={(e) => setQ(e.target.value)} />
                </label>
                <div className="seg" role="tablist">
                    {(['ALL', 'BANNED', 'VERIFIED'] as const).map((f) => <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>{f[0] + f.slice(1).toLowerCase()}</button>)}
                </div>
            </div>
            <div className="card mt-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-ink-3">
                        <tr className="border-b border-line"><th className="p-3 pl-4">User</th><th className="p-3">Role</th><th className="p-3">Trust</th><th className="p-3">Joined</th><th className="p-3 pr-4 text-right">Actions</th></tr>
                    </thead>
                    <tbody>
                        {isLoading && !data && <tr><td colSpan={5} className="p-6 text-center text-ink-2">Loading…</td></tr>}
                        {data?.users.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-ink-2">No users found.</td></tr>}
                        {data?.users.map((u) => (
                            <tr key={u.id} className="border-b border-line last:border-0">
                                <td className="p-3 pl-4">
                                    <div className="flex items-center gap-3">
                                        <Avatar seed={u.avatarSeed} name={u.name} size={36} />
                                        <div className="min-w-0">
                                            <Link href={`/profile/${u.id}`} className="block truncate font-semibold hover:underline">{u.name ?? '—'}</Link>
                                            <div className="truncate text-xs text-ink-3">{u.email}</div>
                                        </div>
                                        {u.isBanned && <span className="badge badge-bad">Banned</span>}
                                        {u.isProfileComplete && <span className="badge badge-ok">Verified</span>}
                                    </div>
                                </td>
                                <td className="p-3">{u.role === 'ADMIN' ? <span className="badge badge-brand">Admin</span> : u.role.toLowerCase()}</td>
                                <td className="num p-3 font-semibold">{u.trustScore}</td>
                                <td className="p-3 text-ink-2">{relativeLabel(u.createdAt)}</td>
                                <td className="p-3 pr-4">
                                    <div className="flex justify-end gap-1">
                                        <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(u, 'VERIFY', !u.isProfileComplete)} title={u.isProfileComplete ? 'Unverify' : 'Verify'}><CheckCircle2 className="h-4 w-4" /></button>
                                        <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(u, 'FORCE_LOGOUT')} title="Force sign-out"><LogOut className="h-4 w-4" /></button>
                                        <button className={`btn btn-sm ${u.isBanned ? 'btn-secondary' : 'btn-danger'}`} disabled={!!busy} onClick={() => act(u, 'BAN', !u.isBanned)}>{u.isBanned ? 'Unban' : 'Ban'}</button>
                                        <button className="btn btn-ghost btn-sm text-bad" disabled={!!busy} onClick={() => setConfirm(u)} title="Delete user"><Trash2 className="h-4 w-4" /></button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <ConfirmDialog
                open={!!confirm}
                onClose={() => setConfirm(null)}
                danger
                title="Delete this user?"
                message={<>This permanently deletes <strong>{confirm?.name ?? confirm?.email}</strong> with all their rides, requests and messages. It can&apos;t be undone.</>}
                confirmText="Delete user"
                busy={!!busy}
                onConfirm={async () => { if (confirm) await act(confirm, 'DELETE'); setConfirm(null); }}
            />
        </>
    );
}

function RidesTab() {
    const [filter, setFilter] = useState<'ALL' | 'OPEN' | 'FULL' | 'COMPLETED' | 'CANCELLED'>('OPEN');
    const { data, isLoading, mutate } = useSWR<{ rides: AdminRide[] }>(`/api/admin/rides?filter=${filter}`, swrFetcher, { keepPreviousData: true });
    const toast = useToast();
    const [confirm, setConfirm] = useState<{ ride: AdminRide; action: 'CANCEL' | 'DELETE' } | null>(null);
    const [busy, setBusy] = useState(false);
    const act = async (ride: AdminRide, action: string) => {
        setBusy(true);
        try {
            await api(`/api/admin/rides/${ride.id}/actions`, { method: 'POST', json: { action } });
            toast.success('Ride updated');
            await mutate();
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    return (
        <>
            <div className="seg max-w-[560px]" role="tablist">
                {(['OPEN', 'FULL', 'COMPLETED', 'CANCELLED', 'ALL'] as const).map((f) => <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>{f[0] + f.slice(1).toLowerCase()}</button>)}
            </div>
            <div className="mt-4 space-y-2">
                {isLoading && !data && <div className="skeleton h-20 w-full !rounded-[20px]" />}
                {data?.rides.length === 0 && <p className="p-6 text-center text-ink-2">No rides here.</p>}
                {data?.rides.map((r) => {
                    const d = new Date(r.departureTime);
                    return (
                        <div key={r.id} className="card flex flex-wrap items-center gap-4 p-4">
                            <div className="min-w-0 flex-1">
                                <Link href={`/ride/${r.id}`} className="font-semibold hover:underline">{shortPlace(r.origin)} → {shortPlace(r.destination)}</Link>
                                <div className="text-sm text-ink-2">{dayLabel(d)}, {timeLabel(d)} · {r.seatsTaken}/{r.seats} seats · {r.totalTripCost ? rupees(r.totalTripCost) : 'no price'} · {r.host?.name ?? r.host?.email ?? 'host'}</div>
                            </div>
                            <span className={`badge ${r.status === 'CANCELLED' ? 'badge-bad' : r.status === 'OPEN' ? 'badge-ok' : ''}`}>{r.status.toLowerCase()}</span>
                            <div className="flex gap-1">
                                {r.status === 'OPEN' && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act(r, 'LOCK')} title="Close to new riders"><Lock className="h-4 w-4" /> Lock</button>}
                                {r.status !== 'CANCELLED' && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => setConfirm({ ride: r, action: 'CANCEL' })}>Cancel</button>}
                                <button className="btn btn-ghost btn-sm text-bad" disabled={busy} onClick={() => setConfirm({ ride: r, action: 'DELETE' })} aria-label="Delete ride"><Trash2 className="h-4 w-4" /></button>
                            </div>
                        </div>
                    );
                })}
            </div>
            <ConfirmDialog
                open={!!confirm}
                onClose={() => setConfirm(null)}
                danger
                title={confirm?.action === 'DELETE' ? 'Delete this ride?' : 'Cancel this ride?'}
                message={confirm?.action === 'DELETE' ? 'The ride and its requests are removed permanently.' : 'The ride is marked cancelled for everyone.'}
                confirmText={confirm?.action === 'DELETE' ? 'Delete ride' : 'Cancel ride'}
                busy={busy}
                onConfirm={async () => { if (confirm) await act(confirm.ride, confirm.action); setConfirm(null); }}
            />
        </>
    );
}

function ReportsTab() {
    const { data, isLoading } = useSWR<{ reports: Report[] }>('/api/admin/reports', swrFetcher);
    if (isLoading) return <div className="skeleton h-24 w-full !rounded-[20px]" />;
    if (!data?.reports.length) return <p className="p-6 text-center text-ink-2">No reports. 🎉</p>;
    return (
        <div className="space-y-2">
            {data.reports.map((r) => {
                const [reason, ...rest] = r.reason.split(' | ');
                return (
                    <div key={r.id} className="card p-4">
                        <div className="flex flex-wrap items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-bad" />
                            <span className="badge badge-bad">{reason.replace(/_/g, ' ').toLowerCase()}</span>
                            <span className="text-sm text-ink-2">
                                <strong className="text-ink">{r.reporter.name ?? r.reporter.email ?? 'Someone'}</strong> reported{' '}
                                {r.reportedUser ? <Link className="font-semibold text-ink hover:underline" href={`/profile/${r.reportedUser.id}`}>{r.reportedUser.name ?? r.reportedUser.email}</Link> : 'a deleted user'}
                            </span>
                            <span className="ml-auto text-xs text-ink-3">{relativeLabel(r.createdAt)}</span>
                        </div>
                        {rest.length > 0 && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-2">{rest.join(' · ')}</p>}
                    </div>
                );
            })}
        </div>
    );
}

const SWITCHES = [
    { key: 'MAINTENANCE_MODE', title: 'Maintenance mode', text: 'Everyone except admins sees a “quick pit stop” screen.' },
    { key: 'PAUSE_NEW_RIDES', title: 'Pause new rides', text: 'Nobody can post a ride until this is off.' },
    { key: 'DISABLE_CHAT', title: 'Disable chat', text: 'Only admins can send messages.' },
];

function SystemTab() {
    const { data, mutate } = useSWR<{ settings: Record<string, string> }>('/api/admin/system', swrFetcher);
    const toast = useToast();
    const set = async (key: string, value: boolean) => {
        try {
            await api('/api/admin/system', { method: 'POST', json: { key, value: String(value) } });
            await mutate();
            toast.success(value ? 'Turned on' : 'Turned off');
        } catch (e) {
            toast.error((e as Error).message);
        }
    };
    return (
        <div className="list-group max-w-[680px]">
            {SWITCHES.map((s) => (
                <label key={s.key} className="row cursor-pointer !py-4">
                    <div className="flex-1">
                        <div className="font-semibold">{s.title}</div>
                        <div className="text-sm text-ink-2">{s.text}</div>
                    </div>
                    <Toggle checked={data?.settings?.[s.key] === 'true'} onChange={(v) => set(s.key, v)} label={s.title} />
                </label>
            ))}
        </div>
    );
}

function BroadcastTab({ master }: { master: boolean }) {
    const { data, mutate } = useSWR<{ broadcast: { id: string; title: string; message: string; createdAt: string } | null }>('/api/admin/broadcast', swrFetcher);
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');
    const [hours, setHours] = useState('24');
    const [busy, setBusy] = useState(false);
    const toast = useToast();
    if (!master) return <p className="text-ink-2">Only the master admin can send announcements.</p>;
    const send = async () => {
        setBusy(true);
        try {
            const h = Number(hours);
            await api('/api/admin/broadcast', { method: 'POST', json: { title: title.trim(), message: message.trim(), expiresAt: h > 0 ? new Date(Date.now() + h * 3600_000).toISOString() : null, isPersistent: true } });
            setTitle('');
            setMessage('');
            toast.success('Announcement live');
            await mutate();
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    return (
        <div className="grid gap-6 lg:grid-cols-2">
            <div className="card space-y-4 p-5">
                <h3 className="font-bold">New announcement</h3>
                <div>
                    <label className="label" htmlFor="bc-title">Title</label>
                    <input id="bc-title" className="field" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Winter break rides are up!" />
                </div>
                <div>
                    <label className="label" htmlFor="bc-msg">Message</label>
                    <textarea id="bc-msg" className="field" maxLength={400} value={message} onChange={(e) => setMessage(e.target.value)} />
                </div>
                <div>
                    <label className="label" htmlFor="bc-hours">Show for (hours, 0 = until removed)</label>
                    <input id="bc-hours" className="field max-w-[160px]" inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value.replace(/\D/g, ''))} />
                </div>
                <button className="btn btn-primary" disabled={busy || !title.trim() || !message.trim()} onClick={send}><Megaphone className="h-4 w-4" /> Publish to everyone</button>
            </div>
            <div className="card p-5">
                <h3 className="font-bold">Live now</h3>
                {data?.broadcast ? (
                    <div className="mt-3 rounded-2xl bg-brand-wash p-4">
                        <div className="font-semibold">{data.broadcast.title}</div>
                        <p className="text-sm text-ink-2">{data.broadcast.message}</p>
                        <button className="btn btn-danger btn-sm mt-3" onClick={async () => { await api('/api/admin/broadcast', { method: 'DELETE' }).catch((e) => toast.error((e as Error).message)); mutate(); }}>Take down</button>
                    </div>
                ) : (
                    <p className="mt-3 text-sm text-ink-2">No active announcement (or you already dismissed it).</p>
                )}
            </div>
        </div>
    );
}
