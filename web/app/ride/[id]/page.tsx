'use client';

import dynamic from 'next/dynamic';
import { use } from 'react';
import useSWR from 'swr';
import { useRouter } from 'next/navigation';
import RideDetail from '@/components/yt/RideDetail';
import { rupees, swrFetcher, viewerPrice, type Ride } from '@/lib/yt';

const RideMap = dynamic(() => import('@/components/yt/RideMap'), { ssr: false, loading: () => <div className="h-full w-full bg-surface-3" /> });

export default function RidePage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const router = useRouter();
    const { data } = useSWR<{ ride: Ride }>(`/api/rides/${id}`, swrFetcher);
    const ride = data?.ride;
    const p = ride ? viewerPrice(ride) : null;
    return (
        <div className="lg:grid lg:h-[calc(100dvh-4rem)] lg:grid-cols-[1fr_480px]">
            <div className="relative isolate h-[36vh] lg:h-full">
                {ride && (
                    <RideMap
                        rides={[{ id: ride.id, color: '#FFB800', label: p !== null ? rupees(p) : '', originLat: ride.originLat, originLng: ride.originLng, destLat: ride.destLat, destLng: ride.destLng }]}
                        activeId={ride.id}
                        padding={{ left: 60, right: 60, top: 60, bottom: 60 }}
                    />
                )}
            </div>
            <div className="relative -mt-6 min-h-[64vh] rounded-t-[28px] bg-surface lg:mt-0 lg:h-[calc(100dvh-4rem)] lg:rounded-none lg:border-l lg:border-line">
                <RideDetail rideId={id} onClose={() => (window.history.length > 1 ? router.back() : router.push('/rides'))} />
            </div>
        </div>
    );
}
