'use client';

import dynamic from 'next/dynamic';

/** Leaflet needs the browser, so this map is loaded on the client only. */
const SosMap = dynamic(() => import('./SosMap'), {
  ssr: false,
  loading: () => <div className="h-[50vh] min-h-[320px] rounded-2xl border border-zinc-800 flex items-center justify-center text-zinc-500 text-sm">Loading map…</div>,
});

export default SosMap;
