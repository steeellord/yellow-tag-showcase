import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Yellow Tag — Campus ride sharing',
    short_name: 'Yellow Tag',
    description: 'Share taxis, autos and cabs with other VIT Vellore students and split the fare.',
    start_url: '/',
    display: 'standalone',
    background_color: '#000000',
    theme_color: '#FFC800',
    icons: [
      { src: '/logo-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/logo-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/logo-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
