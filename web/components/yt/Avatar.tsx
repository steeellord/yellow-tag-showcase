/* eslint-disable @next/next/no-img-element */
import { avatarSrc, initials } from '@/lib/yt';

// A user's avatar: their chosen Yellow Tag artwork ("yt:<asset>"), or the
// same stable default the iOS app picks from their seed, or initials.
export default function Avatar({
    seed,
    name,
    size = 40,
    ring = false,
    className = '',
}: {
    seed?: string | null;
    name?: string | null;
    size?: number;
    ring?: boolean;
    className?: string;
}) {
    const src = avatarSrc(seed, name);
    const style = { width: size, height: size };
    const ringCls = ring ? 'ring-2 ring-brand-fill ring-offset-2 ring-offset-surface' : '';
    if (src) {
        return (
            <img
                src={src}
                alt=""
                width={size}
                height={size}
                loading="lazy"
                className={`shrink-0 rounded-full bg-surface-3 object-cover shadow-[inset_0_0_0_0.5px_var(--line)] ${ringCls} ${className}`}
                style={style}
            />
        );
    }
    let hash = 5381;
    for (const ch of seed || name || 'yellowtag') hash = (hash * 33 + ch.charCodeAt(0)) | 0;
    const hue = Math.abs(hash) % 360;
    return (
        <span
            aria-hidden
            className={`grid shrink-0 place-items-center rounded-full font-bold text-white ${ringCls} ${className}`}
            style={{ ...style, fontSize: size * 0.38, background: `linear-gradient(135deg, hsl(${hue} 45% 68%), hsl(${hue} 55% 48%))` }}
        >
            {initials(name)}
        </span>
    );
}
