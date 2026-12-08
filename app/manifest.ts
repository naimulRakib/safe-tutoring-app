import type { MetadataRoute } from 'next';

/** Lets people "Add to Home Screen" / install ScholarGrid like an app on their phone. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ScholarGrid: home tutors in Dhaka',
    short_name: 'ScholarGrid',
    description: 'Find a home tutor or tuition in Dhaka: requests, matching, chat, agreed terms and classes.',
    start_url: '/home',
    scope: '/',
    display: 'standalone',
    background_color: '#050505',
    theme_color: '#050505',
    categories: ['education'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
