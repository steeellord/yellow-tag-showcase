'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { LogoIcon } from './Logo';
import { playSound } from '@/lib/sound';

type ToastKind = 'success' | 'error' | 'info' | 'notify';
type Toast = { id: number; kind: ToastKind; title: string; body?: string; href?: string };
type ToastApi = {
    toast: (t: Omit<Toast, 'id'>) => void;
    success: (title: string, body?: string) => void;
    error: (title: string, body?: string) => void;
    notify: (title: string, body?: string, href?: string) => void;
};

const Ctx = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
    const c = useContext(Ctx);
    if (!c) throw new Error('useToast outside ToastProvider');
    return c;
}

// iOS-style banners at the top of the window. "notify" banners look like
// a push notification (app icon, title, body) and play the notify sound.
export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const next = useRef(1);

    const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);

    const toast = useCallback((t: Omit<Toast, 'id'>) => {
        const id = next.current++;
        setToasts((all) => [...all.slice(-3), { ...t, id }]);
        if (t.kind === 'notify') playSound('notify');
        else if (t.kind === 'success') playSound('success');
        else if (t.kind === 'error') playSound('error');
        window.setTimeout(() => dismiss(id), t.kind === 'notify' ? 6000 : 4000);
    }, [dismiss]);

    const api: ToastApi = {
        toast,
        success: (title, body) => toast({ kind: 'success', title, body }),
        error: (title, body) => toast({ kind: 'error', title, body }),
        notify: (title, body, href) => toast({ kind: 'notify', title, body, href }),
    };

    return (
        <Ctx.Provider value={api}>
            {children}
            <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-3">
                {toasts.map((t) => (
                    <ToastView key={t.id} t={t} onClose={() => dismiss(t.id)} />
                ))}
            </div>
        </Ctx.Provider>
    );
}

function ToastView({ t, onClose }: { t: Toast; onClose: () => void }) {
    const [, force] = useState(0);
    useEffect(() => {
        const i = window.setInterval(() => force((n) => n + 1), 30000);
        return () => window.clearInterval(i);
    }, []);
    const icon =
        t.kind === 'notify' ? <LogoIcon size={38} /> :
        t.kind === 'success' ? <CheckCircle2 className="h-6 w-6 text-ok" /> :
        t.kind === 'error' ? <AlertCircle className="h-6 w-6 text-bad" /> :
        <Info className="h-6 w-6 text-brand" />;
    const content = (
        <>
            <span className="mt-0.5 shrink-0">{icon}</span>
            <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-semibold">{t.title}</span>
                    {t.kind === 'notify' && <span className="shrink-0 text-xs text-ink-3">now</span>}
                </span>
                {t.body && <span className="mt-0.5 line-clamp-2 block text-sm text-ink-2">{t.body}</span>}
            </span>
        </>
    );
    return (
        <div role="status" className="glass animate-toast pointer-events-auto flex w-full max-w-[420px] items-start gap-3 rounded-[22px] p-3 pr-2 shadow-float">
            {t.href ? (
                <a href={t.href} className="flex min-w-0 flex-1 items-start gap-3" onClick={onClose}>{content}</a>
            ) : (
                <div className="flex min-w-0 flex-1 items-start gap-3">{content}</div>
            )}
            <button onClick={onClose} className="icon-btn !h-7 !w-7 shrink-0" aria-label="Dismiss">
                <X className="h-4 w-4" />
            </button>
        </div>
    );
}
