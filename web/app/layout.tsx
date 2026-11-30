import type { Metadata, Viewport } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { ClerkProvider } from '@clerk/nextjs';
import { UserProvider } from '@/components/UserProvider';
import AppShell from '@/components/yt/AppShell';
import { THEME_SCRIPT } from '@/lib/theme';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', display: 'swap', weight: ['500', '600', '700', '800'] });

// The public address: an explicit NEXT_PUBLIC_SITE_URL, else Vercel's
// production domain for this project.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000');

const description = 'Share taxis, autos and cabs with other VIT Vellore students. Find a ride on the map, split the fare, chat with your group.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Yellow Tag — Campus ride sharing for VIT', template: '%s · Yellow Tag' },
  description,
  applicationName: 'Yellow Tag',
  icons: {
    icon: [
      { url: '/favicon-32.png?v=yt1', type: 'image/png', sizes: '32x32' },
      { url: '/favicon-16.png?v=yt1', type: 'image/png', sizes: '16x16' },
      { url: '/favicon-256.png?v=yt1', type: 'image/png', sizes: '256x256' },
    ],
    apple: [{ url: '/apple-touch-icon.png?v=yt1', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'Yellow Tag' },
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: 'Yellow Tag — Campus ride sharing for VIT',
    description,
    siteName: 'Yellow Tag',
    images: [{ url: '/logo-512.png', width: 512, height: 512, alt: 'Yellow Tag' }],
    type: 'website',
  },
  twitter: { card: 'summary', title: 'Yellow Tag', description, images: ['/logo-512.png'] },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f2f7' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ClerkProvider
      localization={{
        signIn: {
          start: { title: 'Sign in to Yellow Tag', subtitle: 'Welcome back! Pick up where you left off.' },
        },
        signUp: {
          start: { title: 'Join Yellow Tag', subtitle: 'Share rides with other VIT students.' },
        },
      }}
      appearance={{
        layout: { logoImageUrl: '/logo-192.png', logoLinkUrl: '/', socialButtonsVariant: 'blockButton' },
        variables: {
          colorPrimary: '#FFC800',
          colorTextOnPrimaryBackground: '#141417',
          borderRadius: '14px',
          fontFamily: 'var(--font-inter), ui-sans-serif, system-ui, sans-serif',
        },
        elements: {
          card: 'shadow-xl',
          logoImage: 'rounded-[14px]',
          formButtonPrimary: 'font-semibold text-[#141417]',
        },
      }}
    >
      <html lang="en" suppressHydrationWarning className={`${inter.variable} ${jakarta.variable}`}>
        <head>
          {/* Applies the saved light/dark choice before first paint. Static string, no user input. */}
          <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        </head>
        <body className="min-h-dvh bg-bg font-sans text-ink antialiased">
          <UserProvider>
            <AppShell>{children}</AppShell>
          </UserProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
