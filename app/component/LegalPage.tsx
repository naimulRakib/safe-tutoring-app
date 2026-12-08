import Link from 'next/link';
import type { ReactNode } from 'react';

/** Shared frame for the Terms and Privacy pages. */
export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#050505] text-zinc-300">
      <div className="mx-auto max-w-2xl px-5 py-12">
        <Link href="/" className="text-sm text-emerald-400 hover:text-emerald-300">← ScholarGrid</Link>
        <h1 className="text-3xl font-black text-white mt-6">{title}</h1>
        <p className="text-xs text-zinc-500 mt-1">Last updated {updated}</p>
        <div className="mt-8 space-y-6 leading-relaxed [&_h2]:text-white [&_h2]:font-bold [&_h2]:text-lg [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mt-1">
          {children}
        </div>
        <p className="mt-12 text-xs text-zinc-500"><Link href="/terms" className="underline">Terms</Link> · <Link href="/privacy" className="underline">Privacy</Link></p>
      </div>
    </div>
  );
}
