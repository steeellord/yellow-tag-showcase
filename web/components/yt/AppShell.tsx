'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { useClerk, useUser } from '@clerk/nextjs';
import {
    Map as MapIcon, CarFront, MessagesSquare, Plus, ShieldCheck, Crown, UserRound, Keyboard, Megaphone, X, Menu, ChevronDown,
    LogOut, Sun, Moon, Monitor, Info, Ticket,
} from 'lucide-react';
import { useUserContext } from '@/components/UserProvider';
import { ToastProvider, useToast } from './Toast';
import Logo, { LogoIcon } from './Logo';
import Avatar from './Avatar';
import Dialog from './Dialog';
import { confetti } from '@/lib/confetti';
import { getThemePref, setThemePref, type ThemePref } from '@/lib/theme';
import { api, isAdminUser, shortPlace, swrFetcher, type Ride, type RideRequest } from '@/lib/yt';

const NAV = [
    { href: '/rides', label: 'Find a ride', icon: MapIcon, key: 'e' },
    { href: '/create', label: 'Offer a ride', icon: Plus, key: 'n' },
    { href: '/trips', label: 'My trips', icon: CarFront, key: 't' },
    { href: '/inbox', label: 'Inbox', icon: MessagesSquare, key: 'i' },
];

const TABS = [
    { href: '/rides', label: 'Explore', icon: MapIcon },
    { href: '/trips', label: 'Trips', icon: CarFront },
    { href: '/inbox', label: 'Inbox', icon: MessagesSquare },
    { href: '/create', label: 'Post', icon: Plus },
];

const BARE_ROUTES = ['/sign-in', '/sign-up', '/complete-profile', '/maintenance'];
const APP_ROUTES = ['/rides', '/ride/', '/trips', '/inbox', '/create', '/profile', '/admin', '/safety'];

type Conversation = {
    id: string;
    name: string;
    unreadCount: number;
    lastMessage: { content: string; senderId: string; createdAt: string } | null;
};

export default function AppShell({ children }: { children: React.ReactNode }) {
    return (
        <ToastProvider>
            <Shell>{children}</Shell>
        </ToastProvider>
    );
}

function Shell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname() || '/';
    const { user } = useUserContext();
    const { isSignedIn } = useUser();
    const bare = BARE_ROUTES.some((r) => pathname.startsWith(r));
    const isApp = APP_ROUTES.some((r) => pathname.startsWith(r));
    const { data: status } = useSWR<{ maintenance: boolean }>('/api/system/status', swrFetcher, { refreshInterval: 60000 });
    const { data: convData } = useSWR<{ unreadCount: number; conversations: Conversation[] }>(isSignedIn ? '/api/conversations' : null, swrFetcher, { refreshInterval: 12000 });
    const unread = convData?.unreadCount ?? 0;
    const admin = isAdminUser(user);
    const [help, setHelp] = useState(false);
    const [drawer, setDrawer] = useState(false);
    const [scrolled, setScrolled] = useState(false);

    useShortcuts(setHelp);
    useEffect(() => setDrawer(false), [pathname]);
    useEffect(() => {
        const on = () => setScrolled(window.scrollY > 8);
        on();
        window.addEventListener('scroll', on, { passive: true });
        return () => window.removeEventListener('scroll', on);
    }, []);

    if (status?.maintenance && !admin && !bare && !pathname.startsWith('/admin')) {
        return <Maintenance />;
    }

    if (bare) return <>{children}</>;

    const isActive = (href: string) => (href === '/rides' ? pathname.startsWith('/rides') || pathname.startsWith('/ride/') : pathname.startsWith(href));
    const landing = pathname === '/';

    return (
        <div className="min-h-dvh">
            {isSignedIn && <LiveSync conversations={convData?.conversations} />}
            <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-full focus:bg-brand-fill focus:px-4 focus:py-2 focus:font-semibold focus:text-on-brand">
                Skip to content
            </a>

            <header
                className={`fixed inset-x-0 top-0 z-[60] h-16 transition-[background-color,border-color,box-shadow] duration-300 ${landing && !scrolled ? 'on-yellow border-b border-transparent bg-transparent text-[#141417]' : 'border-b border-line bg-[color-mix(in_srgb,var(--bg)_82%,transparent)] backdrop-blur-xl'}`}
            >
                <div className={`mx-auto flex h-full items-center gap-3 px-4 sm:px-6 ${isApp ? '' : 'max-w-[1240px]'}`}>
                    <Logo size={34} className="mr-2 shrink-0" />
                    <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
                        {NAV.map((item) => {
                            const active = isActive(item.href);
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    aria-current={active ? 'page' : undefined}
                                    title={item.key === 'n' ? 'Offer a ride (n)' : `${item.label} (g then ${item.key})`}
                                    className={`relative flex h-10 items-center gap-2 rounded-full px-3.5 text-[0.92rem] font-semibold transition-colors ${active ? 'bg-surface-3 text-ink' : 'text-ink-2 hover:bg-surface-3/70 hover:text-ink'}`}
                                >
                                    {item.label}
                                    {item.href === '/inbox' && unread > 0 && (
                                        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-bad px-1.5 text-[11px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>
                                    )}
                                </Link>
                            );
                        })}
                        <Link href="/safety" className={`flex h-10 items-center gap-2 rounded-full px-3.5 text-[0.92rem] font-semibold ${pathname.startsWith('/safety') ? 'bg-surface-3 text-ink' : 'text-ink-2 hover:bg-surface-3/70 hover:text-ink'}`}>Safety</Link>
                    </nav>
                    <div className="ml-auto flex items-center gap-2">
                        <ThemeButton />
                        {isSignedIn ? (
                            <>
                                <Link href="/create" className="btn btn-primary btn-sm hidden !h-10 !px-4 sm:inline-flex"><Plus className="h-4 w-4" strokeWidth={2.6} /> Post a ride</Link>
                                <UserMenu admin={admin} onHelp={() => setHelp(true)} />
                            </>
                        ) : (
                            <>
                                <Link href="/sign-in" className="btn btn-ghost btn-sm hidden !h-10 sm:inline-flex">Sign in</Link>
                                <Link href="/rides" className="btn btn-primary btn-sm !h-10 !px-4">Find a ride</Link>
                            </>
                        )}
                        <button className="icon-btn lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu" aria-expanded={drawer}><Menu className="h-5 w-5" /></button>
                    </div>
                </div>
            </header>

            <Intro />
            <Broadcast />

            <main id="main" className={`pt-16 ${isApp ? 'pb-[88px] lg:pb-0' : ''}`}>{children}</main>

            {!isApp && <SiteFooter />}

            {/* Tab bar — phones and tablets inside the app */}
            {isApp && (
                <nav className="glass fixed inset-x-3 bottom-3 z-40 grid h-[64px] grid-cols-4 rounded-[26px] px-1 shadow-float lg:hidden" aria-label="App">
                    {TABS.map((item) => {
                        const active = isActive(item.href);
                        const Icon = item.icon;
                        return (
                            <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className={`relative m-1 flex flex-col items-center justify-center gap-0.5 rounded-[20px] text-[11px] font-semibold ${active ? 'bg-brand-wash text-brand' : 'text-ink'}`}>
                                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.5 : 2} />
                                {item.label}
                                {item.href === '/inbox' && unread > 0 && (
                                    <span className="absolute right-[22%] top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bad px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>
                                )}
                            </Link>
                        );
                    })}
                </nav>
            )}

            {/* Slide-out menu — phones and tablets */}
            {drawer && (
                <div className="fixed inset-0 z-[95] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
                    <div className="animate-fade absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
                    <div className="animate-slide absolute bottom-0 right-0 top-0 flex w-[min(340px,88vw)] flex-col bg-surface p-5 shadow-float">
                        <div className="flex items-center justify-between">
                            <Logo size={32} />
                            <button className="icon-btn bg-surface-3" onClick={() => setDrawer(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
                        </div>
                        {isSignedIn && user && (
                            <Link href="/profile" className="mt-6 flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
                                <Avatar seed={user.avatarSeed} name={user.name} size={44} />
                                <span className="min-w-0">
                                    <span className="block truncate font-semibold">{user.name}</span>
                                    <span className="block truncate text-sm text-ink-2">View profile</span>
                                </span>
                            </Link>
                        )}
                        <nav className="mt-4 flex flex-col gap-1" aria-label="Menu">
                            {[...NAV, { href: '/safety', label: 'Safety Center', icon: ShieldCheck }, { href: '/about', label: 'How it works', icon: Info }, ...(admin ? [{ href: '/admin', label: 'Admin console', icon: Crown }] : [])].map((item) => {
                                const Icon = item.icon;
                                return (
                                    <Link key={item.href} href={item.href} className={`flex h-12 items-center gap-3 rounded-2xl px-3 font-semibold ${pathname.startsWith(item.href) ? 'bg-brand-wash' : 'hover:bg-surface-2'}`}>
                                        <Icon className="h-5 w-5 text-ink-2" /> {item.label}
                                        {item.href === '/inbox' && unread > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-bad px-1.5 text-[11px] font-bold text-white">{unread}</span>}
                                    </Link>
                                );
                            })}
                        </nav>
                        <div className="mt-auto">
                            {isSignedIn ? <SignOutButton /> : <Link href="/sign-in" className="btn btn-primary w-full">Sign in</Link>}
                        </div>
                    </div>
                </div>
            )}

            <Dialog open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts" size="sm">
                <ul className="list-group">
                    {[
                        ['/', 'Search rides'],
                        ['n', 'Offer a ride'],
                        ['g  e', 'Find a ride (map)'],
                        ['g  t', 'My trips'],
                        ['g  i', 'Inbox'],
                        ['g  p', 'Profile'],
                        ['j / k', 'Next / previous ride'],
                        ['Esc', 'Close panels and dialogs'],
                        ['?', 'This list'],
                    ].map(([k, label]) => (
                        <li key={k} className="row justify-between">
                            <span className="text-sm">{label}</span>
                            <kbd className="rounded-lg border border-line bg-surface-2 px-2 py-0.5 font-mono text-xs">{k}</kbd>
                        </li>
                    ))}
                </ul>
            </Dialog>
        </div>
    );
}

function ThemeButton() {
    const [pref, setPref] = useState<ThemePref>('system');
    useEffect(() => setPref(getThemePref()), []);
    const next: ThemePref = pref === 'system' ? 'dark' : pref === 'dark' ? 'light' : 'system';
    const Icon = pref === 'dark' ? Moon : pref === 'light' ? Sun : Monitor;
    return (
        <button
            className="icon-btn"
            onClick={() => { setThemePref(next); setPref(next); }}
            aria-label={`Theme: ${pref}. Switch to ${next}`}
            title={`Theme: ${pref === 'system' ? 'auto' : pref}`}
        >
            <Icon className="h-[18px] w-[18px]" />
        </button>
    );
}

function SignOutButton() {
    const { signOut } = useClerk();
    return <button className="btn btn-secondary w-full" onClick={() => signOut({ redirectUrl: '/' })}><LogOut className="h-4 w-4" /> Sign out</button>;
}

// The profile menu: avatar button that opens a dropdown with the account
// pages, theme and sign out. Keyboard: Enter/Space opens, arrows move, Esc closes.
function UserMenu({ admin, onHelp }: { admin: boolean; onHelp: () => void }) {
    const { user } = useUserContext();
    const { signOut } = useClerk();
    const [open, setOpen] = useState(false);
    const [pref, setPref] = useState<ThemePref>('system');
    const ref = useRef<HTMLDivElement>(null);
    const pathname = usePathname();

    useEffect(() => setPref(getThemePref()), [open]);
    useEffect(() => setOpen(false), [pathname]);
    useEffect(() => {
        if (!open) return;
        const onDoc = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
                const i = items.indexOf(document.activeElement as HTMLElement);
                const n = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
                items[n]?.focus();
            }
        };
        document.addEventListener('mousedown', onDoc);
        document.addEventListener('keydown', onKey);
        window.setTimeout(() => ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(), 20);
        return () => {
            document.removeEventListener('mousedown', onDoc);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const item = 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[0.92rem] font-medium hover:bg-surface-2 focus:bg-surface-2 outline-none';
    return (
        <div ref={ref} className="relative">
            <button
                onClick={() => setOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label="Account menu"
                className="flex items-center gap-1.5 rounded-full p-1 pr-2 transition-colors hover:bg-surface-3"
            >
                <Avatar seed={user?.avatarSeed} name={user?.name} size={32} />
                <ChevronDown className={`h-4 w-4 text-ink-2 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <div role="menu" aria-label="Account" className="animate-rise absolute right-0 top-[calc(100%+8px)] z-[60] w-[280px] overflow-hidden rounded-[20px] border border-line bg-surface p-1.5 shadow-float">
                    <div className="flex items-center gap-3 px-3 pb-3 pt-2.5">
                        <Avatar seed={user?.avatarSeed} name={user?.name} size={40} />
                        <div className="min-w-0">
                            <div className="truncate font-semibold">{user?.name ?? 'Your account'}</div>
                            <div className="truncate text-xs text-ink-3">{user?.email}</div>
                        </div>
                    </div>
                    <div className="border-t border-line pt-1.5">
                        <Link role="menuitem" href="/profile" className={item}><UserRound className="h-[18px] w-[18px] text-ink-2" /> Profile & avatar</Link>
                        <Link role="menuitem" href="/trips" className={item}><Ticket className="h-[18px] w-[18px] text-ink-2" /> My trips</Link>
                        <Link role="menuitem" href="/inbox" className={item}><MessagesSquare className="h-[18px] w-[18px] text-ink-2" /> Inbox</Link>
                        <Link role="menuitem" href="/safety" className={item}><ShieldCheck className="h-[18px] w-[18px] text-ink-2" /> Safety Center</Link>
                        {admin && <Link role="menuitem" href="/admin" className={item}><Crown className="h-[18px] w-[18px] text-brand" /> Admin console</Link>}
                    </div>
                    <div className="mt-1.5 border-t border-line px-3 py-2.5">
                        <div className="mb-2 text-xs font-semibold text-ink-3">Theme</div>
                        <div className="seg" role="tablist" aria-label="Theme">
                            {([['system', Monitor, 'Auto'], ['light', Sun, 'Light'], ['dark', Moon, 'Dark']] as const).map(([v, Icon, label]) => (
                                <button key={v} role="tab" aria-selected={pref === v} onClick={() => { setThemePref(v); setPref(v); }} className="flex items-center justify-center gap-1.5 !h-8 !text-[0.8rem]">
                                    <Icon className="h-3.5 w-3.5" /> {label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="border-t border-line pt-1.5">
                        <button role="menuitem" className={item} onClick={() => { setOpen(false); onHelp(); }}><Keyboard className="h-[18px] w-[18px] text-ink-2" /> Keyboard shortcuts <kbd className="ml-auto rounded border border-line px-1.5 text-xs text-ink-3">?</kbd></button>
                        <button role="menuitem" className={`${item} text-bad`} onClick={() => signOut({ redirectUrl: '/' })}><LogOut className="h-[18px] w-[18px]" /> Sign out</button>
                    </div>
                </div>
            )}
        </div>
    );
}

function SiteFooter() {
    return (
        <footer className="border-t border-line bg-surface">
            <div className="mx-auto grid max-w-[1240px] gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
                <div>
                    <Logo size={34} />
                    <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-2">The ride board for VIT Vellore. Find people going your way, split the cab, and travel with students you can check first.</p>
                </div>
                <div>
                    <h3 className="text-sm font-bold">Ride</h3>
                    <ul className="mt-3 space-y-2 text-sm text-ink-2">
                        <li><Link className="hover:text-ink" href="/rides">Find a ride</Link></li>
                        <li><Link className="hover:text-ink" href="/create">Offer a ride</Link></li>
                        <li><Link className="hover:text-ink" href="/trips">My trips</Link></li>
                        <li><Link className="hover:text-ink" href="/inbox">Inbox</Link></li>
                    </ul>
                </div>
                <div>
                    <h3 className="text-sm font-bold">Safety</h3>
                    <ul className="mt-3 space-y-2 text-sm text-ink-2">
                        <li><Link className="hover:text-ink" href="/safety">Safety Center</Link></li>
                        <li><a className="hover:text-ink" href="tel:112">Emergency · 112</a></li>
                        <li><a className="hover:text-ink" href="tel:181">Women helpline · 181</a></li>
                    </ul>
                </div>
                <div>
                    <h3 className="text-sm font-bold">Yellow Tag</h3>
                    <ul className="mt-3 space-y-2 text-sm text-ink-2">
                        <li><Link className="hover:text-ink" href="/about">How it works</Link></li>
                        <li><Link className="hover:text-ink" href="/terms">Terms</Link></li>
                        <li><Link className="hover:text-ink" href="/privacy">Privacy</Link></li>
                    </ul>
                </div>
            </div>
            <div className="border-t border-line">
                <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2 px-6 py-5 text-xs text-ink-3">
                    <span>© {new Date().getFullYear()} Yellow Tag. Made at VIT Vellore.</span>
                    <span>Not affiliated with VIT University.</span>
                </div>
            </div>
        </footer>
    );
}

function useShortcuts(setHelp: (v: boolean) => void) {
    const router = useRouter();
    useEffect(() => {
        let gPressed = 0;
        const onKey = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const t = e.target as HTMLElement | null;
            if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
            if (document.querySelector('[role="dialog"]')) return;
            const now = Date.now();
            if (e.key === 'g') {
                gPressed = now;
                return;
            }
            if (now - gPressed < 1200) {
                const map: Record<string, string> = { e: '/rides', t: '/trips', i: '/inbox', p: '/profile', s: '/safety', h: '/' };
                if (map[e.key]) {
                    e.preventDefault();
                    router.push(map[e.key]);
                }
                gPressed = 0;
                return;
            }
            if (e.key === 'n') {
                e.preventDefault();
                router.push('/create');
            } else if (e.key === '?') {
                e.preventDefault();
                setHelp(true);
            } else if (e.key === '/') {
                e.preventDefault();
                if (window.location.pathname !== '/rides') router.push('/rides?focus=search');
                else window.dispatchEvent(new Event('yt-focus-search'));
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [router, setHelp]);
}

// Live banners while the site is open, like the app: new requests on your
// rides, approvals/declines, new messages and host reminders. It diffs
// polled data against what it saw last time, so nothing fires on load.
function LiveSync({ conversations }: { conversations?: Conversation[] }) {
    const { notify } = useToast();
    const { user } = useUserContext();
    const pathname = usePathname();
    const { data: trips } = useSWR<{ hostedRides: Ride[]; myRequests: RideRequest[] }>('/api/my-rides', swrFetcher, { refreshInterval: 12000 });
    const seenMsg = useRef<Map<string, string> | null>(null);
    const seenReq = useRef<Map<string, string> | null>(null);

    useEffect(() => {
        if (!conversations || !user) return;
        const prev = seenMsg.current;
        const nextMap = new Map<string, string>();
        for (const c of conversations) {
            const stamp = c.lastMessage?.createdAt ?? '';
            nextMap.set(c.id, stamp);
            if (prev && stamp && prev.get(c.id) !== stamp && c.lastMessage && c.lastMessage.senderId !== user.id) {
                const viewing = pathname?.startsWith('/inbox') && new URLSearchParams(window.location.search).get('c') === c.id;
                if (!viewing) {
                    const text = c.lastMessage.content.replace(/^ℹ️\s*/, '');
                    notify(c.name, text, `/inbox?c=${encodeURIComponent(c.id)}`);
                }
            }
        }
        seenMsg.current = nextMap;
    }, [conversations, user, notify, pathname]);

    useEffect(() => {
        if (!trips) return;
        const prev = seenReq.current;
        const nextMap = new Map<string, string>();
        for (const ride of trips.hostedRides ?? []) {
            for (const r of ride.requests ?? []) {
                nextMap.set('h' + r.id, r.status);
                if (prev && !prev.has('h' + r.id) && r.status === 'PENDING') {
                    notify(`${r.userName || r.requester?.name || 'Someone'} wants to join`, `${shortPlace(ride.origin)} → ${shortPlace(ride.destination)} · ${r.seats} seat${r.seats === 1 ? '' : 's'}. Tap to approve.`, '/trips?tab=requests');
                }
            }
        }
        for (const r of trips.myRequests ?? []) {
            nextMap.set('m' + r.id, r.status);
            const before = prev?.get('m' + r.id);
            if (prev && before && before !== r.status && r.ride) {
                if (r.status === 'APPROVED') confetti();
                if (r.status === 'APPROVED') notify("You're in! 🎉", `${shortPlace(r.ride.origin)} → ${shortPlace(r.ride.destination)} is confirmed. Say hi in the ride chat.`, '/trips?tab=joined');
                if (r.status === 'REJECTED') notify('Request declined', `${shortPlace(r.ride.origin)} → ${shortPlace(r.ride.destination)} — the host couldn't take you this time. Try another ride!`, '/rides');
            }
        }
        seenReq.current = nextMap;
    }, [trips, notify]);

    useEffect(() => {
        let stop = false;
        const tick = async () => {
            try {
                const data = await api<{ notifications: { id: string; message: string; type: string }[] }>('/api/notifications');
                if (stop) return;
                for (const n of data.notifications ?? []) notify(n.type === 'RIDE_PING' ? 'Reminder from a rider' : 'Yellow Tag', n.message, '/trips?tab=requests');
            } catch {
                /* offline or signed out */
            }
        };
        const first = window.setTimeout(tick, 4000);
        const i = window.setInterval(tick, 60000);
        return () => {
            stop = true;
            window.clearTimeout(first);
            window.clearInterval(i);
        };
    }, [notify]);

    return null;
}

function Broadcast() {
    const { isSignedIn } = useUser();
    const { data, mutate } = useSWR<{ broadcast: { id: string; title: string; message: string } | null }>('/api/admin/broadcast', swrFetcher, { refreshInterval: 300000 });
    const [hidden, setHidden] = useState<string | null>(null);
    useEffect(() => {
        try {
            setHidden(sessionStorage.getItem('yt-bc-hidden'));
        } catch {
            /* ignore */
        }
    }, []);
    const b = data?.broadcast;
    if (!b || hidden === b.id) return null;
    const dismiss = async () => {
        setHidden(b.id);
        try {
            sessionStorage.setItem('yt-bc-hidden', b.id);
        } catch {
            /* ignore */
        }
        if (isSignedIn) {
            await api('/api/admin/broadcast/ack', { method: 'POST', json: { broadcastId: b.id } }).catch(() => null);
            mutate();
        }
    };
    return (
        <div className="fixed left-1/2 top-[76px] z-30 w-[min(640px,calc(100%-24px))] -translate-x-1/2">
            <div role="status" className="glass animate-rise flex items-start gap-3 rounded-[20px] p-3 shadow-float">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-fill text-on-brand"><Megaphone className="h-[18px] w-[18px]" /></span>
                <div className="min-w-0 flex-1">
                    <div className="font-semibold">{b.title}</div>
                    <div className="text-sm text-ink-2">{b.message}</div>
                </div>
                <button onClick={dismiss} className="icon-btn !h-8 !w-8" aria-label="Dismiss announcement"><X className="h-4 w-4" /></button>
            </div>
        </div>
    );
}

function Maintenance() {
    const quips = useMemo(() => ['Topping up the fuel tank.', 'Polishing the meter.', 'Back before your auto arrives.'], []);
    return (
        <div className="grid min-h-dvh place-items-center bg-bg p-6 text-center">
            <div className="max-w-md">
                <LogoIcon size={88} className="mx-auto shadow-float" />
                <h1 className="display mt-6 text-3xl font-extrabold">Quick pit stop</h1>
                <p className="mt-2 text-ink-2">Yellow Tag is down for a short maintenance break. {quips[new Date().getMinutes() % quips.length]}</p>
            </div>
        </div>
    );
}

// A one-second brand intro on the first page view of a visit: the tag
// drops in on its lanyard over a moving road. The inline script in the
// layout marks repeat views so it is never shown twice in a session.
function Intro() {
    const [gone, setGone] = useState(false);
    useEffect(() => {
        try {
            sessionStorage.setItem('yt-intro', '1');
        } catch {
            /* ignore */
        }
        const t = window.setTimeout(() => setGone(true), 1800);
        return () => window.clearTimeout(t);
    }, []);
    if (gone) return null;
    return (
        <div className="yt-intro fixed inset-0 z-[400] grid place-items-center bg-[#FFC800] text-[#141417]" aria-hidden>
            <div className="flex flex-col items-center">
                <LogoIcon size={104} className="yt-intro-logo shadow-float" />
                <div className="display mt-5 text-3xl font-extrabold tracking-tight">Yellow Tag</div>
                <div className="mt-1 text-sm font-semibold opacity-70">Share the ride. Split the fare.</div>
            </div>
            <div className="yt-road absolute bottom-[18%] left-0 right-0 h-2 opacity-80" />
        </div>
    );
}
