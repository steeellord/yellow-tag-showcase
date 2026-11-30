/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';

// The Yellow Tag app icon: a yellow lanyard holding a taxi tag.
export function LogoIcon({ size = 36, className = '' }: { size?: number; className?: string }) {
    return (
        <img
            src="/logo-192.png"
            alt=""
            width={size}
            height={size}
            className={`shrink-0 ${className}`}
            style={{ width: size, height: size, borderRadius: size * 0.235 }}
        />
    );
}

export function Wordmark({ className = '' }: { className?: string }) {
    return (
        <span className={`display font-extrabold tracking-tight ${className}`}>
            Yellow<span className="text-brand"> Tag</span>
        </span>
    );
}

export default function Logo({ size = 36, href = '/', className = '' }: { size?: number; href?: string; className?: string }) {
    return (
        <Link href={href} className={`inline-flex items-center gap-2.5 rounded-xl ${className}`} aria-label="Yellow Tag home">
            <LogoIcon size={size} />
            <Wordmark className="text-[1.15rem]" />
        </Link>
    );
}
