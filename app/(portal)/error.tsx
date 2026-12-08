'use client';

import { useEffect } from 'react';
import Link from 'next/link';

/**
 * Shown instead of a raw crash if something fails while showing a page
 * (e.g. the database is briefly unreachable). "Try again" re-renders the page.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('[page error]', error.digest ?? '', error.message); }, [error]);
  return (
    <div className="min-h-[70vh] bg-[#050505] text-white flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
        <h1 className="text-2xl font-black">Something went wrong</h1>
        <p className="text-zinc-400">This is usually brief. Please try again; if it keeps happening, try again in a minute.</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button onClick={reset} className="bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl px-5 py-3 text-sm">Try again</button>
          <Link href="/home" className="border border-zinc-700 hover:border-zinc-500 rounded-xl px-5 py-3 text-sm font-semibold">Go to my home</Link>
        </div>
        {error.digest && <p className="text-xs text-zinc-600">Error reference: {error.digest}</p>}
      </div>
    </div>
  );
}
