import Link from 'next/link';
import { EyeOff, Flag, UserX } from 'lucide-react';
import { resolveReport, setReviewHidden, setSuspended } from '@/lib/portal/actions';
import type { AdminReport, AdminStats } from '@/lib/portal/queries';
import SubmitButton from './SubmitButton';
import { Card, EmptyState, btnDanger, btnGhost, btnPrimary, inputCls, timeAgo } from './ui';

const REASON: Record<string, string> = {
  harassment: 'Harassment', inappropriate: 'Inappropriate messages', scam: 'Scam / money', fake_profile: 'Fake profile',
  no_show: 'No-show', other: 'Other',
};
const STAT_LABEL: Array<[keyof AdminStats, string]> = [
  ['students', 'Students'], ['tutors', 'Tutors'], ['new_this_week', 'New this week'], ['open_requests', 'Open requests'],
  ['active_tuitions', 'Active tuitions'], ['classes_held', 'Classes held'], ['open_reports', 'Open reports'], ['suspended', 'Suspended'],
];

export function StatsGrid({ stats }: { stats: AdminStats }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" data-testid="admin-stats">
      {STAT_LABEL.map(([k, label]) => (
        <div key={k} className={`rounded-2xl border p-4 ${k === 'open_reports' && stats[k] > 0 ? 'border-red-500/40 bg-red-500/5' : 'border-zinc-800 bg-zinc-900/40'}`}>
          <p className="text-2xl font-black tabular-nums">{stats[k]}</p>
          <p className="text-xs text-zinc-400">{label}</p>
        </div>
      ))}
    </div>
  );
}

export function ReportsQueue({ reports }: { reports: AdminReport[] }) {
  return (
    <section>
      <h2 className="text-lg font-bold mb-3 flex items-center gap-2"><Flag size={18} className="text-red-400" /> Reports ({reports.length})</h2>
      {reports.length === 0 ? <EmptyState title="No open reports" body="Reports people send about each other appear here." /> : (
        <div className="space-y-3" data-testid="reports-queue">
          {reports.map((r) => (
            <Card key={r.reportId} data-testid="report">
              <p className="font-semibold break-words">
                {r.reportedRole === 'tutor' ? <Link href={`/tutors/${r.reportedId}`} className="hover:text-emerald-300">{r.reportedName ?? 'Someone'}</Link> : (r.reportedName ?? 'Someone')}
                <span className="text-zinc-400 font-normal"> ({r.reportedRole}) · {REASON[r.reason] ?? r.reason}</span>
                {r.reportedSuspended && <span className="ml-2 text-xs text-red-300">already suspended</span>}
              </p>
              <p className="text-xs text-zinc-500">Reported by {r.reporterName ?? 'someone'} · {timeAgo(r.createdAt)}{r.earlierReports > 0 ? ` · reported ${r.earlierReports} time(s) before` : ''}</p>
              {r.details && <p className="text-sm text-zinc-300 mt-2 whitespace-pre-wrap break-words">{r.details}</p>}
              <form action={resolveReport} className="mt-4 space-y-2">
                <input type="hidden" name="reportId" value={r.reportId} /><input type="hidden" name="userId" value={r.reportedId} />
                <input name="note" maxLength={300} placeholder="Note (required to suspend; the person sees it)" aria-label="Note" className={inputCls} />
                <div className="flex flex-wrap gap-2">
                  <button name="decision" value="resolve" className={btnPrimary}>Resolved (warned / handled)</button>
                  {!r.reportedSuspended && <button name="decision" value="suspend" className={btnDanger}>Suspend {r.reportedName ?? 'them'}</button>}
                  <button name="decision" value="dismiss" className={btnGhost}>Dismiss</button>
                </div>
              </form>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

export function SuspendedList({ users }: { users: { userId: string; name: string | null; role: string; since: string; reason: string | null }[] }) {
  if (!users.length) return null;
  return (
    <section>
      <h2 className="text-lg font-bold mb-3 flex items-center gap-2"><UserX size={18} className="text-zinc-400" /> Suspended accounts ({users.length})</h2>
      <Card><ul className="divide-y divide-zinc-800" data-testid="suspended-list">
        {users.map((u) => (
          <li key={u.userId} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="min-w-0 break-words"><b>{u.name ?? 'Someone'}</b> ({u.role}) · {timeAgo(u.since)}<br /><span className="text-zinc-400">{u.reason}</span></span>
            <form action={setSuspended}>
              <input type="hidden" name="userId" value={u.userId} /><input type="hidden" name="suspend" value="no" />
              <SubmitButton className={btnGhost} confirm={`Lift the suspension of ${u.name ?? 'this account'}?`}>Lift suspension</SubmitButton>
            </form>
          </li>
        ))}
      </ul></Card>
    </section>
  );
}

export function RecentReviews({ reviews }: { reviews: { reviewId: string; tutorId: string; tutorName: string | null; rating: number; comment: string | null; createdAt: string; hidden: boolean }[] }) {
  return (
    <section>
      <h2 className="text-lg font-bold mb-3 flex items-center gap-2"><EyeOff size={18} className="text-zinc-400" /> Recent reviews</h2>
      {reviews.length === 0 ? <p className="text-sm text-zinc-500">No reviews yet.</p> : (
        <Card><ul className="divide-y divide-zinc-800" data-testid="admin-reviews">
          {reviews.map((r) => (
            <li key={r.reviewId} className={`py-3 flex flex-wrap items-start justify-between gap-3 text-sm ${r.hidden ? 'opacity-50' : ''}`}>
              <span className="min-w-0 flex-1 break-words">
                <span className="text-amber-300">{'★'.repeat(r.rating)}</span> for <Link href={`/tutors/${r.tutorId}`} className="hover:text-emerald-300">{r.tutorName ?? 'a tutor'}</Link>
                <span className="text-zinc-500"> · {timeAgo(r.createdAt)}{r.hidden ? ' · hidden' : ''}</span>
                {r.comment && <span className="block text-zinc-300 mt-1">{r.comment}</span>}
              </span>
              <form action={setReviewHidden}>
                <input type="hidden" name="reviewId" value={r.reviewId} /><input type="hidden" name="hidden" value={r.hidden ? 'no' : 'yes'} />
                <SubmitButton className={btnGhost}>{r.hidden ? 'Show again' : 'Hide'}</SubmitButton>
              </form>
            </li>
          ))}
        </ul></Card>
      )}
    </section>
  );
}
