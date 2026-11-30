'use client';

import { BadgeCheck, UserRound } from 'lucide-react';
import Avatar from './Avatar';
import VehicleIcon from './VehicleIcon';
import { countdownLabel, dayLabel, kmLabel, rideKm, rupees, seatsLeft, shortPlace, timeLabel, viewerPrice, memberPrice, type Ride } from '@/lib/yt';

export type CardBadge = { text: string; tone?: 'brand' | 'ok' | 'bad' | 'plain' };

// The ride card from the iOS app: time and price up top, the route in an
// inset block with the distance, then the host and seats left.
export default function RideCard({
    ride,
    color = '#FFC800',
    badge,
    asMember = false,
    selected = false,
    onClick,
    onHover,
    compact = false,
}: {
    ride: Ride;
    color?: string;
    badge?: CardBadge | null;
    asMember?: boolean;
    selected?: boolean;
    onClick?: () => void;
    onHover?: (hovering: boolean) => void;
    compact?: boolean;
}) {
    const d = new Date(ride.departureTime);
    const countdown = countdownLabel(d);
    const price = asMember ? memberPrice(ride) : viewerPrice(ride);
    const left = seatsLeft(ride);
    const host = ride.host;
    const verified = host?.isStudent || (host?.trustScore ?? 0) >= 90;

    return (
        <button
            type="button"
            onClick={onClick}
            onMouseMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
                e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
            }}
            onMouseEnter={() => onHover?.(true)}
            onMouseLeave={() => onHover?.(false)}
            onFocus={() => onHover?.(true)}
            onBlur={() => onHover?.(false)}
            aria-pressed={selected}
            data-ride-card={ride.id}
            className={`card spotlight group block w-full text-left transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:shadow-card ${compact ? 'p-3.5' : 'p-4'} ${selected ? '!border-brand-fill shadow-card ring-2 ring-brand-fill/60' : ''}`}
        >
            <div className="flex items-start gap-3.5">
                <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-[16px] text-on-brand shadow-soft" style={{ background: color }}>
                    <VehicleIcon type={ride.vehicleType} className="h-[26px] w-[26px]" />
                </span>
                <div className="min-w-0 flex-1">
                    <div className="num text-[1.45rem] font-extrabold leading-tight">{timeLabel(d)}</div>
                    <div className="text-sm text-ink-2">
                        {dayLabel(d)}
                        {countdown && <span className="font-semibold text-brand"> · {countdown}</span>}
                    </div>
                </div>
                <div className="text-right">
                    <div className="num text-[1.45rem] font-extrabold leading-tight">{price !== null ? rupees(price) : '—'}</div>
                    <div className="text-sm text-ink-2">{price !== null ? (asMember ? 'your share' : 'per seat') : 'price not set'}</div>
                </div>
            </div>

            <div className={`inset mt-3.5 flex items-center gap-3 ${compact ? 'p-3' : 'p-3.5'}`}>
                <div className="flex flex-col items-center self-stretch py-1.5" aria-hidden>
                    <span className="h-3 w-3 rounded-full border-[3px]" style={{ borderColor: color }} />
                    <span className="my-1 w-0 flex-1 border-l-2 border-dotted" style={{ borderColor: color }} />
                    <span className="h-3 w-3 rounded-full" style={{ background: color }} />
                </div>
                <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="truncate font-semibold" title={ride.origin}>{shortPlace(ride.origin)}</div>
                    <div className="truncate font-semibold" title={ride.destination}>{shortPlace(ride.destination)}</div>
                </div>
                <span className="badge shrink-0 !bg-surface-3 !text-ink-2">{kmLabel(rideKm(ride))}</span>
            </div>

            <div className="mt-3.5 flex items-center gap-2.5">
                <Avatar seed={host?.avatarSeed} name={host?.name} size={30} />
                <span className="truncate font-semibold">{host?.name ?? 'Host'}</span>
                {verified && <BadgeCheck className="h-[18px] w-[18px] shrink-0 text-brand" aria-label="Verified" />}
                {typeof host?.trustScore === 'number' && <span className="shrink-0 text-sm text-ink-3">· {host.trustScore}</span>}
                <span className="ml-auto flex shrink-0 items-center gap-1.5">
                    {badge && <span className={`badge ${badge.tone === 'ok' ? 'badge-ok' : badge.tone === 'bad' ? 'badge-bad' : badge.tone === 'plain' ? '' : 'badge-brand'}`}>{badge.text}</span>}
                    <span className={`badge ${left === 0 ? 'badge-bad' : ''}`}>
                        <UserRound className="h-3.5 w-3.5" />
                        {left === 0 ? 'Full' : `${left} left`}
                    </span>
                </span>
            </div>
        </button>
    );
}

export function RideCardSkeleton() {
    return (
        <div className="card p-4" aria-hidden>
            <div className="flex gap-3.5">
                <div className="skeleton h-[52px] w-[52px] !rounded-[16px]" />
                <div className="flex-1 space-y-2 pt-1">
                    <div className="skeleton h-5 w-24" />
                    <div className="skeleton h-4 w-32" />
                </div>
                <div className="skeleton h-6 w-14" />
            </div>
            <div className="skeleton mt-4 h-[72px] w-full !rounded-[18px]" />
            <div className="mt-4 flex items-center gap-2.5">
                <div className="skeleton h-8 w-8 !rounded-full" />
                <div className="skeleton h-4 w-28" />
            </div>
        </div>
    );
}
