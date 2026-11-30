'use client';

import { useState } from 'react';
import { Flag, Ban } from 'lucide-react';
import Dialog from './Dialog';
import { useToast } from './Toast';
import { api, blockUser, REPORT_REASONS } from '@/lib/yt';

// Report someone to the Yellow Tag team, then offer to block them —
// the same two steps as the iOS Safety sheet.
export default function ReportDialog({
    open,
    onClose,
    user,
    rideId,
}: {
    open: boolean;
    onClose: () => void;
    user: { id: string; name?: string | null } | null;
    rideId?: string;
}) {
    const [reason, setReason] = useState('');
    const [details, setDetails] = useState('');
    const [busy, setBusy] = useState(false);
    const [sent, setSent] = useState(false);
    const { success, error } = useToast();

    const close = () => {
        onClose();
        window.setTimeout(() => {
            setReason('');
            setDetails('');
            setSent(false);
        }, 200);
    };

    const submit = async () => {
        if (!user || !reason) return;
        setBusy(true);
        try {
            await api('/api/reports', { method: 'POST', json: { reportedUserId: user.id, reason, details, rideId } });
            setSent(true);
        } catch (e) {
            error('Could not send report', (e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const block = () => {
        if (!user) return;
        blockUser({ id: user.id, name: user.name || 'User' });
        success(`${user.name || 'User'} blocked`, "You won't see their rides or chats on this browser.");
        close();
    };

    const name = user?.name || 'this person';
    return (
        <Dialog open={open} onClose={close} title={sent ? 'Report sent' : `Report ${name}`} size="sm">
            {sent ? (
                <div className="pt-2 text-center">
                    <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-ok-wash text-ok"><Flag className="h-7 w-7" /></span>
                    <p className="mt-4 text-ink-2">Thanks. The Yellow Tag team reviews every report. Do you also want to block {name}?</p>
                    <div className="mt-6 flex flex-col gap-2">
                        <button className="btn btn-danger" onClick={block}><Ban className="h-4 w-4" /> Block {name}</button>
                        <button className="btn btn-ghost" onClick={close}>Not now</button>
                    </div>
                </div>
            ) : (
                <div className="space-y-4 pt-1">
                    <p className="text-sm text-ink-2">Reports are private. {name} won&apos;t know who sent it.</p>
                    <fieldset className="list-group">
                        <legend className="sr-only">Reason</legend>
                        {REPORT_REASONS.map((r) => (
                            <label key={r.id} className="row cursor-pointer hover:bg-surface-2">
                                <input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="h-4 w-4 accent-[var(--brand-fill)]" />
                                <span className="text-[0.95rem]">{r.title}</span>
                            </label>
                        ))}
                    </fieldset>
                    <div>
                        <label className="label" htmlFor="report-details">What happened? (optional)</label>
                        <textarea id="report-details" className="field" maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Add anything that helps us understand." />
                    </div>
                    <button className="btn btn-primary w-full" disabled={!reason || busy} onClick={submit}>{busy ? 'Sending…' : 'Send report'}</button>
                </div>
            )}
        </Dialog>
    );
}
