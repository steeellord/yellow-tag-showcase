import { Suspense } from 'react';
import Explore from '@/components/yt/Explore';

export const metadata = { title: 'Find a ride' };

export default function Page() {
    return (
        <Suspense fallback={null}>
            <Explore />
        </Suspense>
    );
}
