'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useClerk } from '@clerk/nextjs';
import {
    BadgeCheck, Ban, ChevronRight, Crown, FileText, Info, Lock, LogOut, Moon, Pencil, ShieldCheck, Sparkles, CarFront, Sun, Trash2, Volume2, Monitor, Check,
} from 'lucide-react';
import Avatar from './Avatar';
import Dialog from './Dialog';
import ConfirmDialog from './ConfirmDialog';
import { Toggle } from './PostRide';
import { useToast } from './Toast';
import { useUserContext } from '@/components/UserProvider';
import { getThemePref, setThemePref, type ThemePref } from '@/lib/theme';
import { setSoundsEnabled, soundsEnabled, playSound } from '@/lib/sound';
import {
    api, AVATAR_COLLECTIONS, AVATAR_PREFIX, avatarAssetForSeed, getBlocked, isAdminUser, RIDES_NEEDED, unblockUser, type BlockedUser,
} from '@/lib/yt';

export default function Profile() {
    const { user, isLoading, refreshUser } = useUserContext();
    const { signOut } = useClerk();
    const toast = useToast();
    const [picker, setPicker] = useState(false);
    const [editing, setEditing] = useState(false);
    const [theme, setTheme] = useState<ThemePref>('system');
    const [sounds, setSounds] = useState(true);
    const [blocked, setBlocked] = useState<BlockedUser[]>([]);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);

    useEffect(() => {
        setTheme(getThemePref());
        setSounds(soundsEnabled());
        const read = () => setBlocked(getBlocked());
        read();
        window.addEventListener('yt-blocked-change', read);
        return () => window.removeEventListener('yt-blocked-change', read);
    }, []);

    if (isLoading || !user) {
        return (
            <div className="mx-auto max-w-[920px] px-5 pt-10" aria-busy>
                <div className="skeleton h-40 w-full !rounded-[28px]" />
                <div className="mt-4 skeleton h-64 w-full !rounded-[28px]" />
            </div>
        );
    }

    const admin = isAdminUser(user);
    const hosted = user.ridesHosted ?? 0;
    const joined = user.ridesJoined ?? 0;
    const completed = hosted + joined;
    const isHost = admin || hosted > 0;

    const deleteAccount = async () => {
        setDeleting(true);
        try {
            await api('/api/user/delete', { method: 'DELETE' });
            await signOut({ redirectUrl: '/' });
        } catch (e) {
            toast.error('Could not delete account', (e as Error).message);
            setDeleting(false);
        }
    };

    return (
        <div className="mx-auto w-full max-w-[920px] px-5 pb-14 pt-6 lg:px-10 lg:pt-10">
            <h1 className="display text-[2.2rem] font-extrabold">Profile</h1>

            <section className="card mt-5 overflow-hidden">
                <div className="relative h-24 bg-gradient-to-r from-[#ffc800] via-[#ffd84d] to-[#ffb800]" aria-hidden>
                    <div className="absolute inset-0 opacity-30 [background-image:repeating-linear-gradient(90deg,#141417_0_18px,transparent_18px_36px)] [background-size:36px_6px] [background-position:0_100%] [background-repeat:repeat-x]" />
                </div>
                <div className="flex flex-wrap items-end gap-5 px-6 pb-6">
                    <button onClick={() => setPicker(true)} className="group relative -mt-12 rounded-full" aria-label="Change avatar">
                        <Avatar seed={user.avatarSeed} name={user.name} size={112} className="ring-4 ring-surface" />
                        <span className="absolute bottom-1 right-1 grid h-9 w-9 place-items-center rounded-full bg-brand-fill text-on-brand shadow-card transition-transform group-hover:scale-110"><Pencil className="h-4 w-4" /></span>
                    </button>
                    <div className="min-w-0 flex-1 pb-1">
                        <div className="flex items-center gap-2">
                            <h2 className="display truncate text-2xl font-extrabold">{user.name ?? 'You'}</h2>
                            {admin ? <Crown className="h-5 w-5 text-brand" aria-label="Admin" /> : <BadgeCheck className="h-5 w-5 text-brand" aria-label="Verified student" />}
                        </div>
                        <div className="truncate text-ink-2">{[user.dept, user.year].filter(Boolean).join(' · ') || user.email}</div>
                    </div>
                    <button className="btn btn-secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit details</button>
                </div>
                <div className="grid grid-cols-3 border-t border-line">
                    {[
                        ['Hosted', hosted],
                        ['Joined', joined],
                        ['Trust score', user.trustScore ?? 100],
                    ].map(([label, n]) => (
                        <div key={label as string} className="border-line p-4 text-center [&:not(:last-child)]:border-r">
                            <div className="num text-2xl font-extrabold">{n}</div>
                            <div className="text-sm text-ink-2">{label}</div>
                        </div>
                    ))}
                </div>
            </section>

            <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <section>
                    <h3 className="mb-2 px-1 text-sm font-semibold text-ink-2">Perks</h3>
                    <div className="list-group">
                        <Perk icon={<Sparkles className="h-5 w-5" />} title="Liquid avatars" done={admin || completed >= 3} detail={admin || completed >= 3 ? 'Unlocked' : `${3 - completed} more ride${3 - completed === 1 ? '' : 's'} to unlock`} progress={Math.min(1, completed / 3)} />
                        <Perk icon={<CarFront className="h-5 w-5" />} title="Host avatars" done={isHost} detail={isHost ? 'Unlocked' : 'Host a ride to unlock'} progress={isHost ? 1 : 0} />
                        <Perk icon={<Crown className="h-5 w-5" />} title="Legend avatars" done={admin || completed >= 10} detail={admin || completed >= 10 ? 'Unlocked' : `${10 - completed} more ride${10 - completed === 1 ? '' : 's'} to unlock`} progress={Math.min(1, completed / 10)} />
                    </div>

                    <h3 className="mb-2 mt-6 px-1 text-sm font-semibold text-ink-2">Appearance</h3>
                    <div className="list-group">
                        <div className="row">
                            <span className="flex-1 font-medium">Theme</span>
                            <div className="seg w-[260px]" role="tablist" aria-label="Theme">
                                {([['system', Monitor, 'Auto'], ['light', Sun, 'Light'], ['dark', Moon, 'Dark']] as const).map(([v, Icon, label]) => (
                                    <button key={v} role="tab" aria-selected={theme === v} onClick={() => { setTheme(v); setThemePref(v); }} className="flex items-center justify-center gap-1.5">
                                        <Icon className="h-4 w-4" /> {label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <label className="row cursor-pointer">
                            <Volume2 className="h-5 w-5 text-ink-2" />
                            <span className="flex-1 font-medium">Sounds</span>
                            <Toggle checked={sounds} onChange={(v) => { setSounds(v); setSoundsEnabled(v); if (v) playSound('notify'); }} label="Sounds" />
                        </label>
                    </div>
                </section>

                <section>
                    <h3 className="mb-2 px-1 text-sm font-semibold text-ink-2">Safety & account</h3>
                    <div className="list-group">
                        {admin && <NavRow href="/admin" icon={<Crown className="h-5 w-5 text-brand" />} title="Admin console" />}
                        <NavRow href="/safety" icon={<ShieldCheck className="h-5 w-5 text-ok" />} title="Safety Center" />
                        <NavRow href="/terms" icon={<FileText className="h-5 w-5 text-ink-2" />} title="Terms of Service" />
                        <NavRow href="/privacy" icon={<Lock className="h-5 w-5 text-ink-2" />} title="Privacy Policy" />
                        <NavRow href="/about" icon={<Info className="h-5 w-5 text-ink-2" />} title="About Yellow Tag" />
                    </div>

                    <h3 className="mb-2 mt-6 px-1 text-sm font-semibold text-ink-2">Blocked ({blocked.length})</h3>
                    <div className="list-group">
                        {blocked.length === 0 ? (
                            <div className="row text-sm text-ink-2"><Ban className="h-4 w-4" /> You haven&apos;t blocked anyone.</div>
                        ) : (
                            blocked.map((b) => (
                                <div key={b.id} className="row">
                                    <Avatar name={b.name} seed={null} size={32} />
                                    <span className="flex-1 font-medium">{b.name}</span>
                                    <button className="btn btn-secondary btn-sm" onClick={() => { unblockUser(b.id); toast.success(`${b.name} unblocked`); }}>Unblock</button>
                                </div>
                            ))
                        )}
                    </div>

                    <div className="mt-6 flex flex-wrap gap-2">
                        <button className="btn btn-secondary" onClick={() => signOut({ redirectUrl: '/' })}><LogOut className="h-4 w-4" /> Sign out</button>
                        <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete account</button>
                    </div>
                </section>
            </div>

            <AvatarPicker
                open={picker}
                onClose={() => setPicker(false)}
                current={avatarAssetForSeed(user.avatarSeed)}
                admin={admin}
                isHost={isHost}
                completed={completed}
                onPick={async (asset) => {
                    try {
                        await api('/api/user/me', { method: 'PUT', json: { avatarSeed: AVATAR_PREFIX + asset } });
                        await refreshUser();
                        toast.success('Avatar updated', 'Everyone sees it on your rides and in chats.');
                        setPicker(false);
                    } catch (e) {
                        toast.error((e as Error).message);
                    }
                }}
            />
            {editing && <EditDetails onClose={() => setEditing(false)} onSaved={refreshUser} />}
            <ConfirmDialog
                open={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                onConfirm={deleteAccount}
                busy={deleting}
                danger
                title="Delete your account?"
                message="Your profile, rides, requests and messages are permanently deleted. This can't be undone."
                confirmText="Delete forever"
            />
        </div>
    );
}

function Perk({ icon, title, detail, done, progress }: { icon: React.ReactNode; title: string; detail: string; done: boolean; progress: number }) {
    return (
        <div className="row">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${done ? 'bg-brand-fill text-on-brand' : 'bg-surface-3 text-ink-2'}`}>{icon}</span>
            <div className="min-w-0 flex-1">
                <div className="font-semibold">{title}</div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-brand-fill transition-all" style={{ width: `${progress * 100}%` }} /></div>
            </div>
            <span className={`text-sm ${done ? 'font-semibold text-ok' : 'text-ink-2'}`}>{detail}</span>
        </div>
    );
}

function NavRow({ href, icon, title }: { href: string; icon: React.ReactNode; title: string }) {
    return (
        <Link href={href} className="row">
            {icon}
            <span className="flex-1 font-medium">{title}</span>
            <ChevronRight className="h-4 w-4 text-ink-3" />
        </Link>
    );
}

function AvatarPicker({
    open, onClose, current, admin, isHost, completed, onPick,
}: {
    open: boolean; onClose: () => void; current: string | null; admin: boolean; isHost: boolean; completed: number; onPick: (asset: string) => Promise<void>;
}) {
    const [saving, setSaving] = useState<string | null>(null);
    const lockReason = (id: string): string | null => {
        if (admin) return null;
        if (id === 'signature') return 'Admin';
        if (id === 'host' && !isHost) return 'Host a ride to unlock';
        const need = RIDES_NEEDED[id];
        if (need && completed < need) return `${need - completed} more ride${need - completed === 1 ? '' : 's'} to unlock`;
        return null;
    };
    return (
        <Dialog open={open} onClose={onClose} title="Choose your avatar" size="lg">
            <p className="mb-4 text-sm text-ink-2">Your avatar shows on your rides, in chats and on your profile for everyone in Yellow Tag — on the app and the web.</p>
            {AVATAR_COLLECTIONS.map((c) => {
                const locked = lockReason(c.id);
                return (
                    <div key={c.id} className="mb-6">
                        <div className="mb-2 flex items-center justify-between">
                            <h4 className="font-bold">{c.title}</h4>
                            <span className={`badge ${locked ? '' : 'badge-ok'}`}>{locked ? <><Lock className="h-3 w-3" /> {locked}</> : 'Unlocked'}</span>
                        </div>
                        <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-7">
                            {c.assets.map((a) => {
                                const sel = current === a;
                                return (
                                    <button
                                        key={a}
                                        disabled={!!locked || !!saving}
                                        onClick={async () => { setSaving(a); await onPick(a); setSaving(null); }}
                                        aria-label={`${c.title} avatar ${a.replace(/\D/g, '')}${sel ? ' (current)' : ''}`}
                                        aria-pressed={sel}
                                        className={`relative aspect-square rounded-full transition-transform hover:scale-105 disabled:cursor-not-allowed disabled:hover:scale-100 ${sel ? 'ring-[3px] ring-brand-fill ring-offset-2 ring-offset-surface' : ''}`}
                                    >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={`/avatars/${a}.png`} alt="" loading="lazy" className={`h-full w-full rounded-full bg-surface-3 object-cover ${locked ? 'opacity-35 grayscale' : ''}`} />
                                        {sel && <span className="absolute -right-0.5 -top-0.5 grid h-6 w-6 place-items-center rounded-full bg-brand-fill text-on-brand"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>}
                                        {locked && <Lock className="absolute inset-0 m-auto h-4 w-4 text-ink-2" />}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </Dialog>
    );
}

function EditDetails({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<unknown> }) {
    const { user } = useUserContext();
    const toast = useToast();
    const [name, setName] = useState(user?.name ?? '');
    const [dept, setDept] = useState(user?.dept ?? '');
    const [year, setYear] = useState(user?.year ?? '');
    const [phone, setPhone] = useState(user?.phone ?? '');
    const [gender, setGender] = useState(user?.gender ?? 'PREFER_NOT_TO_SAY');
    const [busy, setBusy] = useState(false);
    const save = async () => {
        setBusy(true);
        const body: Record<string, string> = { name: name.trim(), gender };
        if (dept.trim()) body.dept = dept.trim();
        if (year.trim()) body.year = year.trim();
        if (phone.trim()) body.phone = phone.trim();
        try {
            await api('/api/user/me', { method: 'PUT', json: body });
            await onSaved();
            toast.success('Profile saved');
            onClose();
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    return (
        <Dialog open onClose={onClose} title="Edit details" footer={<button className="btn btn-primary w-full" onClick={save} disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save'}</button>}>
            <div className="space-y-4">
                <div>
                    <label className="label" htmlFor="pf-name">Name</label>
                    <input id="pf-name" className="field" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className="label" htmlFor="pf-dept">Course / school</label>
                        <input id="pf-dept" className="field" maxLength={100} placeholder="B.Tech CSE" value={dept} onChange={(e) => setDept(e.target.value)} />
                    </div>
                    <div>
                        <label className="label" htmlFor="pf-year">Year</label>
                        <select id="pf-year" className="field" value={year} onChange={(e) => setYear(e.target.value)}>
                            <option value="">—</option>
                            {['1st year', '2nd year', '3rd year', '4th year', '5th year', 'PG', 'PhD', 'Faculty', 'Staff'].map((y) => <option key={y}>{y}</option>)}
                        </select>
                    </div>
                </div>
                <div>
                    <label className="label" htmlFor="pf-phone">Phone</label>
                    <input id="pf-phone" className="field" inputMode="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div>
                    <label className="label" htmlFor="pf-gender">Gender (used for same-gender rides)</label>
                    <select id="pf-gender" className="field" value={gender} onChange={(e) => setGender(e.target.value)}>
                        <option value="FEMALE">Female</option>
                        <option value="MALE">Male</option>
                        <option value="OTHER">Other</option>
                        <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                    </select>
                </div>
            </div>
        </Dialog>
    );
}
