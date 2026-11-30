'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BadgeCheck, Ban, Flag } from 'lucide-react';
import Avatar from './Avatar';
import ReportDialog from './ReportDialog';
import { useToast } from './Toast';
import { useUserContext } from '@/components/UserProvider';
import { blockUser, swrFetcher } from '@/lib/yt';

type PublicUser = {
    id: string;
    name: string | null;
    trustScore: number;
    avatarSeed: string | null;
    dept: string | null;
    year: string | null;
    isStudent: boolean;
    createdAt: string;
    stats: { ridesHosted: number; ridesTaken: number };
};

export default function PublicProfile({ id }: { id: string }) {
    const { data, error, isLoading } = useSWR<{ user: PublicUser }>(`/api/users/${id}`, swrFetcher);
    const { user: me } = useUserContext();
    const [report, setReport] = useState(false);
    const toast = useToast();
    const router = useRouter();
    const u = data?.user;

    return (
        <div className="mx-auto w-full max-w-[640px] px-5 pb-14 pt-6 lg:pt-10">
            <button className="icon-btn" onClick={() => router.back()} aria-label="Back"><ArrowLeft className="h-5 w-5" /></button>
            {isLoading && <div className="skeleton mt-4 h-72 w-full !rounded-[28px]" />}
            {error && <p className="mt-10 text-center text-ink-2">This profile isn&apos;t available.</p>}
            {u && (
                <section className="card mt-4 p-6 text-center">
                    <Avatar seed={u.avatarSeed} name={u.name} size={120} className="mx-auto" />
                    <h1 className="display mt-4 flex items-center justify-center gap-2 text-2xl font-extrabold">
                        {u.name ?? 'Yellow Tag rider'}
                        {(u.isStudent || u.trustScore >= 90) && <BadgeCheck className="h-6 w-6 text-brand" aria-label="Verified" />}
                    </h1>
                    <p className="text-ink-2">{[u.dept, u.year].filter(Boolean).join(' · ') || 'VIT Vellore'}</p>
                    <p className="mt-1 text-sm text-ink-3">Member since {new Date(u.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
                    <div className="mt-6 grid grid-cols-3 gap-2">
                        {[['Hosted', u.stats.ridesHosted], ['Joined', u.stats.ridesTaken], ['Trust', u.trustScore]].map(([l, n]) => (
                            <div key={l as string} className="inset p-3">
                                <div className="num text-2xl font-extrabold">{n}</div>
                                <div className="text-sm text-ink-2">{l}</div>
                            </div>
                        ))}
                    </div>
                    {me && me.id !== u.id && (
                        <div className="mt-6 flex justify-center gap-2">
                            <button className="btn btn-secondary" onClick={() => setReport(true)}><Flag className="h-4 w-4" /> Report</button>
                            <button className="btn btn-danger" onClick={() => { blockUser({ id: u.id, name: u.name || 'User' }); toast.success(`${u.name || 'User'} blocked`); router.push('/rides'); }}><Ban className="h-4 w-4" /> Block</button>
                        </div>
                    )}
                    {me?.id === u.id && <Link href="/profile" className="btn btn-secondary mt-6">Edit your profile</Link>}
                </section>
            )}
            <ReportDialog open={report} onClose={() => setReport(false)} user={u ? { id: u.id, name: u.name } : null} />
        </div>
    );
}
