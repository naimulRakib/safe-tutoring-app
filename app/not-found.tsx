import Link from 'next/link';

/** Shown for any page that doesn't exist, or a tutor/request that is no longer available. */
export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
        <p className="text-6xl font-black text-zinc-500" aria-hidden>404</p>
        <h1 className="text-2xl font-black">This page isn&apos;t here</h1>
        <p className="text-zinc-400">
          The link may be old, or the tutor or request is no longer available.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link href="/tutors" className="bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl px-5 py-3 text-sm">Browse tutors</Link>
          <Link href="/home" className="border border-zinc-700 hover:border-zinc-500 rounded-xl px-5 py-3 text-sm font-semibold">Go to my home</Link>
        </div>
      </div>
    </div>
  );
}
