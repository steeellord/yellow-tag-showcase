import type { LucideIcon } from 'lucide-react';

export default function EmptyState({ icon: Icon, title, message, action }: { icon: LucideIcon; title: string; message: string; action?: React.ReactNode }) {
    return (
        <div className="animate-rise mx-auto flex max-w-sm flex-col items-center px-6 py-14 text-center">
            <span className="grid h-[84px] w-[84px] place-items-center rounded-full bg-brand-wash text-brand">
                <Icon className="h-9 w-9" strokeWidth={2.2} />
            </span>
            <h3 className="display mt-5 text-xl font-bold">{title}</h3>
            <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-2">{message}</p>
            {action && <div className="mt-5">{action}</div>}
        </div>
    );
}
