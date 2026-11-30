'use client';

import dynamic from 'next/dynamic';

/** Leaflet needs the browser (it touches `window`), so the map is loaded on the client only. */
const MapView = dynamic(() => import('./MapView'), {
  ssr: false,
  loading: () => <div className="h-[58vh] min-h-[340px] rounded-2xl border border-zinc-800 flex items-center justify-center text-zinc-500 text-sm">Loading map…</div>,
});

export default MapView;
