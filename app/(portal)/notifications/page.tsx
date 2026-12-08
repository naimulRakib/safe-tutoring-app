import Link from 'next/link';
import { BadgeCheck, Bell, CalendarClock, Handshake, MessageSquare, Star, UserCheck, UserX, Wallet } from 'lucide-react';
import { requirePage } from '@/lib/portal/session';
import { openNotifications, type Notice } from '@/lib/portal/queries';
import { EmptyState, PageHeader } from '@/app/component/portal/ui';
import { serverNow } from '@/lib/portal/time';

const ICON: Record<string, typeof Bell> = {
  application: UserCheck, invite: UserCheck, accepted: Handshake, declined: UserX, filled: UserX, withdrawn: UserX,
  message: MessageSquare, agreement: Handshake, class: CalendarClock, verification: BadgeCheck, review: Star, fee: Wallet,
};

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} day${d === 1 ? '' : 's'} ago`
    : new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short' });
}

/** Everything that happened that needs me. Opening this page marks them read. */
export default async function NotificationsPage() {
  const user = await requirePage();
  const list: Notice[] = await openNotifications(user.id);
  const now = serverNow();
  const fresh = list.filter((n) => n.isNew).length;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Notifications" subtitle={fresh ? `${fresh} new` : 'You are all caught up.'} />
      {list.length === 0 ? (
        <EmptyState title="Nothing yet" body="Applications, messages, agreed terms and class changes will show up here."
          href={user.role === 'student' ? '/student' : '/tutor'} cta={user.role === 'student' ? 'My requests' : 'Tuition feed'} />
      ) : (
        <ul className="space-y-2" data-testid="notifications">
          {list.map((n) => {
            const Icon = ICON[n.kind] ?? Bell;
            return (
              <li key={n.id}>
                <Link href={n.link} data-new={n.isNew ? 'true' : undefined}
                  className={`flex gap-3 rounded-2xl border p-4 min-w-0 transition-colors ${n.isNew ? 'border-emerald-500/40 bg-emerald-500/5 hover:border-emerald-400' : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-600'}`}>
                  <Icon size={18} className={`mt-0.5 shrink-0 ${n.isNew ? 'text-emerald-400' : 'text-zinc-500'}`} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{n.title}</p>
                    {n.body && <p className="text-sm text-zinc-400 break-words line-clamp-2">{n.body}</p>}
                    <p className="text-xs text-zinc-500 mt-1">{ago(n.createdAt, now)}{n.isNew && <span className="ml-2 text-emerald-400 font-bold">New</span>}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
