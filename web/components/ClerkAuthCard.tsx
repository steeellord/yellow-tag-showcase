'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, RefreshCw, TriangleAlert, Users, IndianRupee, ShieldCheck } from 'lucide-react';
import { ClerkLoaded, ClerkLoading, SignIn, SignUp } from '@clerk/nextjs';
import { LogoIcon, Wordmark } from '@/components/yt/Logo';

const LOAD_TIMEOUT_MS = 15000;

function MarkReady({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

// Split screen on laptops: the Yellow Tag pitch on a yellow panel, the
// Clerk form on the right. On phones it's just the logo and the form.
export default function ClerkAuthCard({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const [clerkReady, setClerkReady] = useState(false);
  const [clerkFailed, setClerkFailed] = useState(false);
  const markReady = useCallback(() => setClerkReady(true), []);
  const isSignIn = mode === 'sign-in';

  useEffect(() => {
    if (clerkReady) return;
    const t = setTimeout(() => setClerkFailed(true), LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [clerkReady]);

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#FFC800] p-12 text-[#141417] lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full bg-white/25 blur-3xl" aria-hidden />
        <div className="absolute bottom-0 left-0 right-0 h-3 [background-image:repeating-linear-gradient(90deg,#141417_0_28px,transparent_28px_56px)]" aria-hidden />
        <Link href="/" className="relative inline-flex items-center gap-3">
          <LogoIcon size={48} />
          <span className="display text-2xl font-extrabold">Yellow Tag</span>
        </Link>
        <div className="relative max-w-lg">
          <h1 className="display text-[3.4rem] font-extrabold leading-[1.02]">Share the ride.<br />Split the fare.</h1>
          <p className="mt-5 text-lg font-medium opacity-80">The campus ride board for VIT Vellore. Airport runs, station drops, weekend trips home — find someone going your way.</p>
          <ul className="mt-8 space-y-3 text-base font-semibold">
            <li className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#141417] text-[#FFC800]"><Users className="h-4 w-4" /></span> Only students, with real profiles</li>
            <li className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#141417] text-[#FFC800]"><IndianRupee className="h-4 w-4" /></span> Fair split that updates as people join</li>
            <li className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#141417] text-[#FFC800]"><ShieldCheck className="h-4 w-4" /></span> Boarding OTP, ride chat and reporting</li>
          </ul>
        </div>
        <p className="relative text-sm font-medium opacity-70">Also on iPhone.</p>
      </aside>

      <main className="flex flex-col items-center justify-center px-4 py-10">
        <Link href="/" className="mb-6 flex items-center gap-2 text-sm font-medium text-ink-2 hover:text-ink">
          <ArrowLeft size={16} /> Back to Yellow Tag
        </Link>
        <div className="mb-6 flex flex-col items-center gap-3 text-center lg:hidden">
          <LogoIcon size={56} className="shadow-card" />
          <Wordmark className="text-2xl" />
        </div>
        <p className="mb-4 text-sm text-ink-2">{isSignIn ? 'Sign in with your college account' : 'Create your Yellow Tag account'}</p>

        {clerkFailed && !clerkReady ? (
          <div className="card flex w-full max-w-md flex-col items-center gap-4 px-6 py-8 text-center" role="alert">
            <TriangleAlert size={32} className="text-bad" />
            <p className="text-base font-semibold">Sign-in didn&apos;t load</p>
            <p className="text-sm text-ink-2">The sign-in form took too long to appear. This is usually a slow connection — try again.</p>
            <button type="button" onClick={() => window.location.reload()} className="btn btn-primary">
              <RefreshCw size={16} /> Try again
            </button>
          </div>
        ) : (
          <>
            <ClerkLoading>
              <div className="card flex w-full max-w-md flex-col items-center gap-4 px-6 py-10 text-center" role="status" aria-live="polite">
                <span className="h-10 w-10 animate-spin rounded-full border-[3px] border-brand-wash border-t-brand-fill" />
                <p className="text-sm font-medium text-ink-2">{isSignIn ? 'Loading sign-in…' : 'Loading sign-up…'}</p>
              </div>
            </ClerkLoading>
            <ClerkLoaded>
              <MarkReady onReady={markReady} />
              {isSignIn ? (
                <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" fallbackRedirectUrl="/" />
              ) : (
                <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/" />
              )}
            </ClerkLoaded>
          </>
        )}
      </main>
    </div>
  );
}
