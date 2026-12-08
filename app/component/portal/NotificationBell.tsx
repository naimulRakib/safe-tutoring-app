'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { fetchUnreadCount } from '@/lib/portal/actions';

/**
 * The bell in the top bar, with the number of unread notifications. The number
 * comes with every page; while the tab is open it is also re-checked quietly
 * every 30 seconds, so a new application or message shows without reloading.
 */
export default function NotificationBell({ initial, label: word = 'Notifications', unreadWord = 'unread' }: { initial: number; label?: string; unreadWord?: string }) {
  const [count, setCount] = useState(initial);
  useEffect(() => { const t = setTimeout(() => setCount(initial), 0); return () => clearTimeout(t); }, [initial]);
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      const n = await fetchUnreadCount();
      if (n >= 0) setCount(n);
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  const label = count ? `${word}, ${count} ${unreadWord}` : word;
  return (
    <Link href="/notifications" aria-label={label} title={label} data-testid="bell"
      className="relative px-2.5 py-2 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800/70 shrink-0">
      <Bell size={18} />
      {count > 0 && (
        <span data-testid="bell-count" className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
