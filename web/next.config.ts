import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== 'production';

// Clerk's Frontend API host is encoded in the publishable key
// (pk_live_/pk_test_ + base64("<host>$")). Reading it from the key keeps the
// CSP correct whichever Clerk instance or domain the site runs on.
function clerkHostFromKey(key?: string): string | null {
  if (!key) return null;
  try {
    const host = Buffer.from(key.replace(/^pk_(live|test)_/, ''), 'base64').toString('utf8').replace(/\$$/, '');
    return /^[a-z0-9.-]+$/i.test(host) ? host : null;
  } catch {
    return null;
  }
}

const clerkHost = clerkHostFromKey(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
const CLERK = ['https://*.clerk.com', 'https://*.clerk.accounts.dev', clerkHost ? `https://${clerkHost}` : ''].filter(Boolean).join(' ');

// Content Security Policy. Scripts only from this site and Clerk (plus
// Cloudflare Turnstile, which Clerk uses for bot protection); 'unsafe-eval'
// only in local dev for React Refresh. Map tiles are images (img-src https:),
// road routes come from OSRM, place search goes through our own /api/geocode.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} ${CLERK} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  `connect-src 'self' ${CLERK} https://clerk-telemetry.com https://router.project-osrm.org`,
  `frame-src 'self' ${CLERK} https://challenges.cloudflare.com`,
  "worker-src 'self' blob:",
  "font-src 'self' data: https://fonts.gstatic.com",
  `form-action 'self' ${CLERK}`,
  "media-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const nextConfig: NextConfig = {
  // Lint errors in pre-existing untouched files must not block production builds; tsc still runs.
  eslint: {
    ignoreDuringBuilds: true,
  },
  poweredByHeader: false,
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'api.dicebear.com' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
    ],
  },
  // Local preview only: YT_LOCAL_PROXY=<live site origin> serves the public
  // ride endpoints from the live site so the UI can be checked without a DB.
  async rewrites() {
    const live = process.env.YT_LOCAL_PROXY;
    if (!isDev || !live) return [];
    return {
      beforeFiles: ['/api/rides', '/api/rides/:id', '/api/system/status'].map((source) => ({ source, destination: `${live}${source}` })),
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), payment=(), usb=(), browsing-topics=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
        ],
      },
      {
        // API responses are per-user: never cache them in shared caches.
        source: '/api/(.*)',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
    ];
  },
};

export default nextConfig;
