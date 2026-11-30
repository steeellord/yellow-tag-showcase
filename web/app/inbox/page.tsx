import { Suspense } from 'react';
import Inbox from '@/components/yt/Inbox';

export const metadata = { title: 'Inbox' };

export default function Page() {
    return (
        <Suspense fallback={null}>
            <Inbox />
        </Suspense>
    );
}
