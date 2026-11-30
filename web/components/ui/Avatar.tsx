'use client';

import { useState } from 'react';
import Image from 'next/image';
import { getAvatarUrl } from '@/lib/avatar';

interface AvatarProps {
  seed?: string | null;
  name?: string | null;
  size?: number;
  className?: string;
}

function initials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '');
}

export default function Avatar({ seed, name, size = 40, className = '' }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        aria-label={name ?? 'User'}
        className={`flex shrink-0 items-center justify-center rounded-full bg-brand-500 font-bold text-white ${className}`}
        style={{ width: size, height: size, fontSize: Math.max(12, size * 0.36) }}
      >
        {initials(name).toUpperCase()}
      </div>
    );
  }

  return (
    <Image
      src={getAvatarUrl(seed || name)}
      alt={name ?? 'User'}
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
