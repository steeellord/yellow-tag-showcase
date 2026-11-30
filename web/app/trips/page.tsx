import { Suspense } from 'react';
import Trips from '@/components/yt/Trips';

export const metadata = { title: 'Trips' };

export default function Page() {
    return (
        <Suspense fallback={null}>
            <Trips />
        </Suspense>
    );
}
