'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// One modal for the whole site: a centred card on laptops, a bottom
// sheet on phones. Esc closes, focus moves in and returns on close,
// Tab stays inside, and the page behind does not scroll.
export default function Dialog({
    open,
    onClose,
    title,
    children,
    footer,
    size = 'md',
    labelledBy,
}: {
    open: boolean;
    onClose: () => void;
    title?: React.ReactNode;
    children: React.ReactNode;
    footer?: React.ReactNode;
    size?: 'sm' | 'md' | 'lg';
    labelledBy?: string;
}) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const previous = document.activeElement as HTMLElement | null;
        const node = ref.current;
        const focusables = () =>
            Array.from(node?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter((el) => !el.hasAttribute('disabled'));
        window.setTimeout(() => (focusables()[1] ?? focusables()[0])?.focus(), 30);
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
            }
            if (e.key === 'Tab') {
                const f = focusables();
                if (f.length === 0) return;
                const first = f[0];
                const last = f[f.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };
        document.addEventListener('keydown', onKey, true);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey, true);
            document.body.style.overflow = overflow;
            previous?.focus?.();
        };
    }, [open, onClose]);

    if (!open || typeof document === 'undefined') return null;
    const width = size === 'sm' ? 'sm:max-w-[400px]' : size === 'lg' ? 'sm:max-w-[680px]' : 'sm:max-w-[520px]';

    return createPortal(
        <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6" role="presentation">
            <div className="animate-fade absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
            <div
                ref={ref}
                role="dialog"
                aria-modal="true"
                aria-labelledby={labelledBy}
                aria-label={typeof title === 'string' ? title : undefined}
                className={`animate-rise relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-float sm:rounded-[28px] ${width}`}
            >
                <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4 sm:px-6 sm:pt-5">
                    <div className="display text-lg font-bold">{title}</div>
                    <button onClick={onClose} className="icon-btn -mr-2 bg-surface-3" aria-label="Close">
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <div className="scroll-thin flex-1 overflow-y-auto px-5 pb-5 sm:px-6">{children}</div>
                {footer && <div className="border-t border-line px-5 py-4 sm:px-6">{footer}</div>}
            </div>
        </div>,
        document.body,
    );
}
