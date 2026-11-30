'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { LogoIcon } from '@/components/yt/Logo';
import { api } from '@/lib/yt';

export default function CompleteProfile() {
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [form, setForm] = useState({ name: '', age: '', gender: '', registrationNumber: '' });

    useEffect(() => {
        api<{ user: { name?: string; isProfileComplete?: boolean } | null }>('/api/user/me')
            .then((d) => {
                if (d.user?.isProfileComplete) router.replace('/');
                else if (d.user?.name) setForm((f) => ({ ...f, name: d.user!.name ?? '' }));
            })
            .catch(() => null);
    }, [router]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await api('/api/user/complete-profile', { method: 'POST', json: form });
            router.replace('/');
        } catch (err) {
            setError((err as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

    return (
        <div className="grid min-h-dvh place-items-center bg-bg px-4 py-10">
            <form onSubmit={submit} className="card w-full max-w-md p-7">
                <LogoIcon size={56} />
                <h1 className="display mt-5 text-2xl font-extrabold">Finish your profile</h1>
                <p className="mt-1 text-ink-2">Riders see your name and gender, so it has to be real.</p>
                <div className="mt-6 space-y-4">
                    <div>
                        <label className="label" htmlFor="cp-name">Full name</label>
                        <input id="cp-name" required maxLength={100} className="field" value={form.name} onChange={set('name')} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="label" htmlFor="cp-age">Age</label>
                            <input id="cp-age" required type="number" min={16} max={80} className="field" value={form.age} onChange={set('age')} />
                        </div>
                        <div>
                            <label className="label" htmlFor="cp-gender">Gender</label>
                            <select id="cp-gender" required className="field" value={form.gender} onChange={set('gender')}>
                                <option value="" disabled>Choose</option>
                                <option value="FEMALE">Female</option>
                                <option value="MALE">Male</option>
                                <option value="OTHER">Other</option>
                            </select>
                        </div>
                    </div>
                    <div>
                        <label className="label" htmlFor="cp-reg">Registration number</label>
                        <input id="cp-reg" required maxLength={30} className="field uppercase" placeholder="22BCE1234" value={form.registrationNumber} onChange={set('registrationNumber')} />
                    </div>
                </div>
                {error && <p className="mt-4 rounded-xl bg-bad-wash p-3 text-sm text-bad" role="alert">{error}</p>}
                <button className="btn btn-primary btn-lg mt-6 w-full" disabled={busy}>{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Continue'}</button>
            </form>
        </div>
    );
}
