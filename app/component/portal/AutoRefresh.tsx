'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Re-fetches the page's server data every few seconds (used for the chat), only
 * while the tab is visible AND no form on the page is still saving.
 *
 * That last part matters: a refresh that lands in the middle of a save swallows
 * the save's result, and the form is left on "Please wait…" forever even though
 * the data was stored. (Found by deliberately slowing a save to 8 s, longer than
 * the refresh interval.) Forms mark themselves with data-pending while saving.
 */
export default function AutoRefresh({ seconds = 6 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (document.querySelector('[data-pending="true"]')) return; // a form is saving: try again next time
      router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}
