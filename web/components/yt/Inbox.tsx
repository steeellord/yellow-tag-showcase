'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { ArrowLeft, ArrowUp, CarFront, Flag, Info, MessagesSquare, Search } from 'lucide-react';
import Avatar from './Avatar';
import EmptyState from './EmptyState';
import ReportDialog from './ReportDialog';
import { useToast } from './Toast';
import { useUserContext } from '@/components/UserProvider';
import { api, dayLabel, getBlocked, relativeLabel, swrFetcher, timeLabel } from '@/lib/yt';

type Member = { id: string; name: string | null; avatarSeed: string | null };
type Conversation = {
    id: string;
    type: string;
    name: string;
    otherUser: Member | null;
    lastMessage: { content: string; senderId: string; createdAt: string } | null;
    updatedAt: string;
    unreadCount: number;
    rideId: string | null;
    departureTime: string | null;
    members: Member[] | null;
};
type Message = { id: string; content: string; senderId: string; createdAt: string; sender?: Member; pending?: boolean };

const isNotice = (m: { content: string }) => m.content.startsWith('ℹ️');
const noticeText = (s: string) => s.replace(/^ℹ️\s*/, '');

export default function Inbox() {
    const params = useSearchParams();
    const router = useRouter();
    const activeId = params.get('c');
    const { data, isLoading, error, mutate } = useSWR<{ conversations: Conversation[] }>('/api/conversations', swrFetcher, { refreshInterval: 12000 });
    const [q, setQ] = useState('');
    const [kind, setKind] = useState<'all' | 'rides' | 'direct'>('all');
    const [blocked, setBlockedIds] = useState<Set<string>>(new Set());

    useEffect(() => {
        const read = () => setBlockedIds(new Set(getBlocked().map((b) => b.id)));
        read();
        window.addEventListener('yt-blocked-change', read);
        return () => window.removeEventListener('yt-blocked-change', read);
    }, []);

    const conversations = useMemo(() => {
        const list = (data?.conversations ?? []).filter((c) => !(c.otherUser && blocked.has(c.otherUser.id)));
        return list.filter((c) => {
            if (kind === 'rides' && !c.rideId) return false;
            if (kind === 'direct' && c.rideId) return false;
            if (q && !c.name.toLowerCase().includes(q.toLowerCase())) return false;
            return true;
        });
    }, [data, blocked, kind, q]);

    const active = data?.conversations.find((c) => c.id === activeId) ?? null;
    // A chat that was just created isn't in the cached list yet: refetch.
    useEffect(() => {
        if (activeId && data && !active) mutate();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeId, !!data, !!active]);
    const open = (id: string | null) => router.replace(id ? `/inbox?c=${encodeURIComponent(id)}` : '/inbox', { scroll: false });

    return (
        <div className="md:h-[calc(100dvh-4rem)] md:p-4">
            <div className="flex h-[calc(100dvh-64px-88px)] overflow-hidden bg-surface md:h-full md:rounded-[30px] md:border md:border-line md:shadow-card">
                {/* List */}
                <section aria-label="Conversations" className={`flex w-full flex-col border-r border-line md:w-[360px] md:shrink-0 ${activeId ? 'hidden md:flex' : 'flex'}`}>
                    <div className="px-4 pt-5">
                        <h1 className="display text-[1.9rem] font-extrabold">Inbox</h1>
                        <label className="relative mt-3 block">
                            <span className="sr-only">Search chats</span>
                            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
                            <input className="field !h-10 !rounded-full pl-10" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
                        </label>
                        <div className="seg mt-3" role="tablist" aria-label="Chat type">
                            {(['all', 'rides', 'direct'] as const).map((k) => (
                                <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'All' : k === 'rides' ? 'Ride chats' : 'Direct'}</button>
                            ))}
                        </div>
                    </div>
                    <ul className="scroll-thin mt-3 min-h-0 flex-1 overflow-y-auto px-2 pb-4">
                        {isLoading && Array.from({ length: 5 }, (_, i) => (
                            <li key={i} className="flex items-center gap-3 p-3"><div className="skeleton h-12 w-12 !rounded-full" /><div className="flex-1 space-y-2"><div className="skeleton h-4 w-32" /><div className="skeleton h-3 w-48" /></div></li>
                        ))}
                        {error && <li className="p-6 text-center text-sm text-ink-2">Couldn&apos;t load chats.</li>}
                        {!isLoading && !error && conversations.length === 0 && (
                            <li><EmptyState icon={MessagesSquare} title="No chats yet" message="When a host approves you (or you approve a rider), a group chat for that ride opens here automatically." /></li>
                        )}
                        {conversations.map((c) => (
                            <li key={c.id}>
                                <button
                                    onClick={() => open(c.id)}
                                    aria-current={c.id === activeId ? 'true' : undefined}
                                    className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors ${c.id === activeId ? 'bg-brand-wash' : 'hover:bg-surface-2'}`}
                                >
                                    <ConvAvatar c={c} />
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-baseline justify-between gap-2">
                                            <span className={`truncate ${c.unreadCount ? 'font-bold' : 'font-semibold'}`}>{c.name}</span>
                                            {c.lastMessage && <span className="shrink-0 text-xs text-ink-3">{relativeLabel(c.lastMessage.createdAt)}</span>}
                                        </span>
                                        <span className="flex items-center justify-between gap-2">
                                            <span className={`truncate text-sm ${c.unreadCount ? 'text-ink' : 'text-ink-2'}`}>{c.lastMessage ? noticeText(c.lastMessage.content) : c.rideId ? 'Ride chat opened' : 'Say hi'}</span>
                                            {c.unreadCount > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand-fill px-1.5 text-[11px] font-bold text-on-brand">{c.unreadCount}</span>}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>

                {/* Thread */}
                <section aria-label="Messages" className={`min-w-0 flex-1 flex-col ${activeId ? 'flex' : 'hidden md:flex'}`}>
                    {activeId ? (
                        <Thread key={activeId} id={activeId} conv={active} onBack={() => open(null)} />
                    ) : (
                        <div className="grid flex-1 place-items-center">
                            <EmptyState icon={MessagesSquare} title="Pick a chat" message="Ride chats close one day after the ride. Be kind, share the pickup spot, and settle the fare in person." />
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}

function ConvAvatar({ c, size = 48 }: { c: Conversation; size?: number }) {
    if (c.rideId) {
        const members = (c.members ?? []).slice(0, 3);
        if (members.length >= 2) {
            return (
                <span className="relative shrink-0" style={{ width: size, height: size }}>
                    <Avatar seed={members[0].avatarSeed} name={members[0].name} size={size * 0.66} className="absolute left-0 top-0 ring-2 ring-surface" />
                    <Avatar seed={members[1].avatarSeed} name={members[1].name} size={size * 0.66} className="absolute bottom-0 right-0 ring-2 ring-surface" />
                </span>
            );
        }
        return <span className="grid shrink-0 place-items-center rounded-full bg-brand-fill text-on-brand" style={{ width: size, height: size }}><CarFront className="h-1/2 w-1/2" /></span>;
    }
    return <Avatar seed={c.otherUser?.avatarSeed} name={c.otherUser?.name ?? c.name} size={size} />;
}

function Thread({ id, conv, onBack }: { id: string; conv: Conversation | null; onBack: () => void }) {
    const { user } = useUserContext();
    const toast = useToast();
    const { mutate: globalMutate } = useSWRConfig();
    const [messages, setMessages] = useState<Message[] | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const [text, setText] = useState('');
    const [sending, setSending] = useState(false);
    const [report, setReport] = useState<Member | null>(null);
    const [showMembers, setShowMembers] = useState(false);
    const bottom = useRef<HTMLDivElement>(null);
    const scroller = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const lastCount = useRef(0);

    const load = useCallback(async () => {
        try {
            let all: Message[] = [];
            let cursor: string | null = null;
            for (let page = 0; page < 10; page++) {
                const url: string = `/api/messages?conversationId=${encodeURIComponent(id)}${cursor ? `&cursor=${cursor}` : ''}`;
                const res: { messages: Message[] } = await api<{ messages: Message[] }>(url);
                all = all.concat(res.messages);
                if (res.messages.length < 50) break;
                cursor = res.messages[res.messages.length - 1].id;
            }
            setMessages((prev) => {
                const pending = (prev ?? []).filter((m) => m.pending);
                return [...all, ...pending.filter((p) => !all.some((a) => a.content === p.content && a.senderId === p.senderId && Math.abs(new Date(a.createdAt).getTime() - new Date(p.createdAt).getTime()) < 60000))];
            });
            setFailed(null);
        } catch (e) {
            setFailed((e as Error).message);
        }
    }, [id]);

    useEffect(() => {
        load();
        const i = window.setInterval(load, 4000);
        return () => window.clearInterval(i);
    }, [load]);

    // Mark read on open and whenever new messages arrive.
    useEffect(() => {
        if (!messages) return;
        if (messages.length !== lastCount.current) {
            const near = !scroller.current || scroller.current.scrollHeight - scroller.current.scrollTop - scroller.current.clientHeight < 240;
            if (near || lastCount.current === 0) bottom.current?.scrollIntoView({ block: 'end', behavior: lastCount.current === 0 ? 'auto' : 'smooth' });
            lastCount.current = messages.length;
            api(`/api/conversations/${encodeURIComponent(id)}/read`, { method: 'POST' }).then(() => globalMutate('/api/conversations')).catch(() => null);
        }
    }, [messages, id, globalMutate]);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    const send = async () => {
        const content = text.trim();
        if (!content || sending || !user) return;
        if (content.length > 2000) {
            toast.error('Message is too long', 'Keep it under 2000 characters.');
            return;
        }
        setSending(true);
        const temp: Message = { id: 'tmp-' + Date.now(), content, senderId: user.id, createdAt: new Date().toISOString(), sender: { id: user.id, name: user.name, avatarSeed: user.avatarSeed ?? null }, pending: true };
        setMessages((m) => [...(m ?? []), temp]);
        setText('');
        try {
            const res = await api<{ message: Message }>('/api/messages', { method: 'POST', json: { conversationId: id, content } });
            setMessages((m) => (m ?? []).map((x) => (x.id === temp.id ? { ...res.message, sender: temp.sender } : x)));
            globalMutate('/api/conversations');
        } catch (e) {
            setMessages((m) => (m ?? []).filter((x) => x.id !== temp.id));
            setText(content);
            toast.error('Not sent', (e as Error).message);
        } finally {
            setSending(false);
            inputRef.current?.focus();
        }
    };

    const grouped = useMemo(() => {
        const out: { day: string; items: Message[] }[] = [];
        for (const m of messages ?? []) {
            const day = dayLabel(new Date(m.createdAt));
            if (!out.length || out[out.length - 1].day !== day) out.push({ day, items: [] });
            out[out.length - 1].items.push(m);
        }
        return out;
    }, [messages]);

    const isGroup = !!conv?.rideId || conv?.type === 'GROUP' || id.startsWith('ride-');
    const memberCount = conv?.members?.length ?? 0;

    return (
        <>
            <header className="flex items-center gap-3 border-b border-line px-3 py-3 md:px-5">
                <button className="icon-btn md:hidden" onClick={onBack} aria-label="Back to chats"><ArrowLeft className="h-5 w-5" /></button>
                {conv && <ConvAvatar c={conv} size={42} />}
                <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{conv?.name ?? (id.startsWith('ride-') ? 'Ride chat' : 'Chat')}</div>
                    <div className="truncate text-xs text-ink-2">
                        {conv?.rideId
                            ? `${memberCount} in this ride${conv.departureTime ? ` · ${dayLabel(new Date(conv.departureTime))}, ${timeLabel(new Date(conv.departureTime))}` : ''}`
                            : id.startsWith('ride-') ? 'Loading ride…' : 'Direct message'}
                    </div>
                </div>
                {conv?.rideId && <Link href={`/ride/${conv.rideId}`} className="btn btn-secondary btn-sm"><CarFront className="h-4 w-4" /> <span className="hidden sm:inline">View ride</span></Link>}
                {isGroup && conv?.members && <button className="icon-btn" onClick={() => setShowMembers((v) => !v)} aria-label="Members" aria-expanded={showMembers}><Info className="h-5 w-5" /></button>}
                {!isGroup && conv?.otherUser && <button className="icon-btn" onClick={() => setReport(conv.otherUser)} aria-label="Report"><Flag className="h-4 w-4" /></button>}
            </header>

            {showMembers && conv?.members && (
                <div className="animate-fade border-b border-line bg-surface-2 px-5 py-3">
                    <div className="flex flex-wrap gap-2">
                        {conv.members.map((m) => (
                            <span key={m.id} className="flex items-center gap-2 rounded-full bg-surface py-1 pl-1 pr-2 text-sm shadow-soft">
                                <Avatar seed={m.avatarSeed} name={m.name} size={26} />
                                <Link href={`/profile/${m.id}`} className="font-semibold hover:underline">{m.id === user?.id ? 'You' : m.name ?? 'Rider'}</Link>
                                {m.id !== user?.id && <button className="text-ink-3 hover:text-bad" aria-label={`Report ${m.name ?? 'member'}`} onClick={() => setReport(m)}><Flag className="h-3.5 w-3.5" /></button>}
                            </span>
                        ))}
                    </div>
                </div>
            )}

            <div ref={scroller} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-6" aria-live="polite">
                {failed && !messages && <p className="py-10 text-center text-ink-2">{failed}</p>}
                {!messages && !failed && <div className="space-y-3">{Array.from({ length: 4 }, (_, i) => <div key={i} className={`skeleton h-10 w-2/3 !rounded-[18px] ${i % 2 ? 'ml-auto' : ''}`} />)}</div>}
                {messages && messages.length === 0 && <p className="py-10 text-center text-sm text-ink-2">No messages yet. Say hi and agree on the pickup spot.</p>}
                {grouped.map((g) => (
                    <div key={g.day}>
                        <div className="my-4 text-center text-xs font-semibold text-ink-3">{g.day}</div>
                        {g.items.map((m, i) => {
                            if (isNotice(m)) {
                                return (
                                    <div key={m.id} className="my-3 flex justify-center">
                                        <span className="max-w-[85%] rounded-full bg-surface-2 px-3.5 py-1.5 text-center text-xs font-medium text-ink-2">{noticeText(m.content)}</span>
                                    </div>
                                );
                            }
                            const mine = m.senderId === user?.id;
                            const prev = g.items[i - 1];
                            const next = g.items[i + 1];
                            const firstOfRun = !prev || prev.senderId !== m.senderId || isNotice(prev);
                            const lastOfRun = !next || next.senderId !== m.senderId || isNotice(next);
                            return (
                                <div key={m.id} className={`flex items-end gap-2 ${mine ? 'justify-end' : ''} ${firstOfRun ? 'mt-3' : 'mt-0.5'}`}>
                                    {!mine && isGroup && (lastOfRun ? <Avatar seed={m.sender?.avatarSeed} name={m.sender?.name} size={28} /> : <span className="w-7 shrink-0" />)}
                                    <div className={`max-w-[75%] ${mine ? 'items-end' : 'items-start'} flex flex-col`}>
                                        {!mine && isGroup && firstOfRun && <span className="mb-0.5 ml-3 text-xs font-semibold text-ink-3">{m.sender?.name?.split(' ')[0] ?? 'Rider'}</span>}
                                        <div
                                            className={`whitespace-pre-wrap break-words px-3.5 py-2 text-[0.95rem] leading-snug ${mine ? 'bg-brand-fill text-on-brand' : 'bg-surface-3 text-ink'} ${m.pending ? 'opacity-60' : ''}`}
                                            style={{ borderRadius: mine ? `20px 20px ${lastOfRun ? '6px' : '20px'} 20px` : `20px 20px 20px ${lastOfRun ? '6px' : '20px'}` }}
                                            title={new Date(m.createdAt).toLocaleString('en-IN')}
                                        >
                                            {m.content}
                                        </div>
                                        {lastOfRun && <span className="mx-2 mt-0.5 text-[11px] text-ink-3">{m.pending ? 'Sending…' : timeLabel(new Date(m.createdAt))}</span>}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ))}
                <div ref={bottom} />
            </div>

            <form
                className="flex items-end gap-2 border-t border-line p-3 md:px-5"
                onSubmit={(e) => {
                    e.preventDefault();
                    send();
                }}
            >
                <label className="flex-1">
                    <span className="sr-only">Message</span>
                    <textarea
                        ref={inputRef}
                        rows={1}
                        value={text}
                        maxLength={2000}
                        onChange={(e) => {
                            setText(e.target.value);
                            e.target.style.height = 'auto';
                            e.target.style.height = Math.min(140, e.target.scrollHeight) + 'px';
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                send();
                            }
                        }}
                        placeholder="Message"
                        className="block max-h-[140px] min-h-[44px] w-full resize-none rounded-[22px] border border-line bg-surface-2 px-4 py-2.5 text-[0.95rem] outline-none focus:border-brand-fill focus:bg-surface"
                    />
                </label>
                <button type="submit" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-fill text-on-brand transition-transform active:scale-95 disabled:opacity-40" disabled={!text.trim() || sending} aria-label="Send message">
                    <ArrowUp className="h-5 w-5" strokeWidth={2.6} />
                </button>
            </form>

            <ReportDialog open={!!report} onClose={() => setReport(null)} user={report} rideId={conv?.rideId ?? undefined} />
        </>
    );
}
