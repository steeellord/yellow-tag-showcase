'use client';

import Dialog from './Dialog';

export default function ConfirmDialog({
    open,
    onClose,
    onConfirm,
    title,
    message,
    confirmText = 'Confirm',
    danger = false,
    busy = false,
}: {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: React.ReactNode;
    confirmText?: string;
    danger?: boolean;
    busy?: boolean;
}) {
    return (
        <Dialog open={open} onClose={onClose} title={title} size="sm">
            <p className="text-ink-2">{message}</p>
            <div className="mt-6 flex justify-end gap-2">
                <button className="btn btn-ghost" onClick={onClose}>Keep it</button>
                <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmText}</button>
            </div>
        </Dialog>
    );
}
