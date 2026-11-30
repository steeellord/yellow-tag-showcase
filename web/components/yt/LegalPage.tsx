import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
    return (
        <div className="mx-auto w-full max-w-[760px] px-5 pb-16 pt-6 lg:pt-10">
            <Link href="/profile" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-ink-2 hover:text-ink">
                <ArrowLeft className="h-4 w-4" /> Back
            </Link>
            <article className="card p-6 sm:p-10">
                <h1 className="display text-[2.2rem] font-extrabold leading-tight">{title}</h1>
                <p className="mt-1 text-sm text-ink-3">Last updated {updated}</p>
                <div className="mt-8 space-y-7 text-[0.98rem] leading-relaxed text-ink-2 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-ink [&_a]:font-semibold [&_a]:text-brand [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
                    {children}
                </div>
            </article>
        </div>
    );
}
