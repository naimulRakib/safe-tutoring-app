'use client';

import { useLinkStatus } from 'next/link';

/**
 * A small pulsing dot inside a nav link while the page it opens is loading, so
 * a tap never looks ignored. (Deliberately NOT a route-level loading.tsx: that
 * swaps the whole page out on refresh and wiped form results such as the
 * class check-in code.)
 */
export default function NavPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 align-middle transition-opacity ${pending ? 'opacity-100 animate-pulse' : 'opacity-0'}`} />;
}
