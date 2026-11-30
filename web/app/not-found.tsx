import Link from 'next/link';
import { LogoIcon } from '@/components/yt/Logo';

export default function NotFound() {
  return (
    <div className="grid min-h-[80dvh] place-items-center p-6 text-center">
      <div className="max-w-md">
        <LogoIcon size={84} className="mx-auto shadow-float" />
        <h1 className="display mt-6 text-3xl font-extrabold">Wrong turn</h1>
        <p className="mt-2 text-ink-2">This page doesn&apos;t exist or the ride was removed. Head back to the map to find another one.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/rides" className="btn btn-primary">Back to the map</Link>
          <Link href="/create" className="btn btn-secondary">Post a ride</Link>
        </div>
      </div>
    </div>
  );
}
