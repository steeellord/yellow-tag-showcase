'use client';

import React, { createContext, useContext, useEffect, useRef } from 'react';
import { useUser, useClerk } from '@clerk/nextjs';
import useSWR from 'swr';

// Define User Interface (Mirroring Prisma Schema / API response)
export interface UserProfile {
    id: string;
    name: string;
    email: string;
    dept?: string;
    year?: string;
    phone?: string;
    age?: number;
    gender?: string;
    trustScore: number;
    role: string;
    uniqueId?: string;
    isStudent?: boolean;
    emailVerified?: boolean;
    provider?: string;
    trustedContacts?: string[];
    registrationNumber?: string;
    idCardImageUrl?: string;
    // Preserved for future ride system re-integration (currently always 0)
    ridesHosted?: number;
    ridesJoined?: number;
    avatarSeed?: string;
    tokenVersion?: number;
    isBanned?: boolean;
}

interface UserContextType {
    user: UserProfile | null;
    isLoading: boolean;
    isAuthLoaded: boolean;
    // True when the signed-in user's profile fetch failed (server error,
    // timeout, or non-JSON response). Lets pages show a retry state
    // instead of a spinner that never resolves or a signed-out screen.
    loadError: boolean;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    refreshUser: (data?: any, opts?: boolean | any) => Promise<any>;
}

const UserContext = createContext<UserContextType>({
    user: null,
    isLoading: true,
    isAuthLoaded: false,
    loadError: false,
    refreshUser: async () => { },
});

export const useUserContext = () => useContext(UserContext);

// Bounded fetch: the old fetcher never timed out and never checked the
// status, so a hung or 5xx profile endpoint left every consumer spinning
// on isLoading forever. 15s then SWR records an error and loadError flips.
const fetcher = (url: string) =>
    fetch(url, { signal: AbortSignal.timeout(15000) }).then((res) => {
        if (!res.ok) throw new Error(`Profile request failed (${res.status})`);
        return res.json();
    });

export const UserProvider = ({ children }: { children: React.ReactNode }) => {
    const { isLoaded, isSignedIn } = useUser();
    const { signOut } = useClerk();

    // Track previous sign-in state to detect transitions
    const prevSignedIn = useRef<boolean | undefined>(undefined);

    // Only fetch DB user if Clerk is loaded and signed in
    const shouldFetch = isLoaded && isSignedIn;

    const { data: dbUser, error, mutate } = useSWR(
        shouldFetch ? '/api/user/me' : null,
        fetcher,
        {
            revalidateOnFocus: false,
            revalidateOnMount: true,      // Always fetch fresh on mount
            dedupingInterval: 5000,       // Short dedup: allows fast refresh after login
            fallbackData: undefined,      // No stale fallback — avoid showing wrong state
        }
    );

    // AUTH STATE TRANSITION HANDLER
    // Phase 2 fix: clear SWR cache on sign-out (prevents profile flash on logout)
    // and trigger immediate re-fetch on sign-in (prevents profile not appearing on login)
    useEffect(() => {
        if (!isLoaded) return;

        const wasSignedIn = prevSignedIn.current;
        const nowSignedIn = !!isSignedIn;

        if (wasSignedIn === undefined) {
            // First render — just record current state
            prevSignedIn.current = nowSignedIn;
            return;
        }

        if (wasSignedIn && !nowSignedIn) {
            // User just signed out — immediately clear cached user data
            // This prevents the brief profile flash after logout
            mutate(undefined, { revalidate: false });
        }

        if (!wasSignedIn && nowSignedIn) {
            // User just signed in — trigger immediate fresh fetch
            // This ensures profile appears right after login without waiting for dedup interval
            mutate();
        }

        prevSignedIn.current = nowSignedIn;
    }, [isLoaded, isSignedIn, mutate]);

    // Security & Force Logout Logic
    useEffect(() => {
        if (!dbUser?.user) return;

        const currentUser = dbUser.user;

        // 1. Check Ban Status
        if (currentUser.isBanned) {
            signOut();
            return;
        }

        // 2. Check Token Version (Force Logout on version mismatch)
        const storedVersion = localStorage.getItem('token_version');
        const currentVersion = currentUser.tokenVersion || 1;

        if (storedVersion) {
            const parsedStored = parseInt(storedVersion, 10);
            if (currentVersion > parsedStored) {
                localStorage.setItem('token_version', currentVersion.toString());
                signOut();
                return;
            }
        }

        if (!storedVersion || parseInt(storedVersion) < currentVersion) {
            localStorage.setItem('token_version', currentVersion.toString());
        }

    }, [dbUser, signOut]);

    // Composite loading state:
    // Loading if Clerk not ready, or if signed in but user data not yet fetched
    const isLoading = !isLoaded || (!!isSignedIn && !dbUser && !error);

    return (
        <UserContext.Provider value={{
            user: dbUser?.user || null,
            isLoading,
            isAuthLoaded: isLoaded,
            loadError: !!error,
            refreshUser: mutate
        }}>
            {children}
        </UserContext.Provider>
    );
};
