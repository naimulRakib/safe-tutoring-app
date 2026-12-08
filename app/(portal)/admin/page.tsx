import Link from 'next/link';
import { BadgeCheck, ExternalLink } from 'lucide-react';
import { requireAdminPage } from '@/lib/portal/session';
import { adminModeration, sosFeed, verificationQueue, type QueueItem } from '@/lib/portal/queries';
import { RecentReviews, ReportsQueue, StatsGrid, SuspendedList } from '@/app/component/portal/AdminModeration';
import SosPanel from '@/app/component/portal/SosPanel';
import { reviewVerification } from '@/lib/portal/actions';
import { createClient } from '@/app/utils/supabase/server';
import { Card, EmptyState, Notice, PageHeader, btnDanger, btnPrimary, inputCls, timeAgo } from '@/app/component/portal/ui';

/** Admin area. Only people the owner has made admins (npm run admin:grant) can open it. */
export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdminPage();
  const sp = await searchParams;
  const [queue, sos, mod] = await Promise.all([verificationQueue(admin.id), sosFeed(admin.id), adminModeration(admin.id)]);

  // A short-lived link to each document, made with the ADMIN's own session (storage rules allow admins to read).
  const supabase = await createClient();
  const links = new Map<string, string>();
  await Promise.all(queue.map(async (q: QueueItem) => {
    const { data } = await supabase.storage.from('verification').createSignedUrl(q.documentPath, 600);
    if (data?.signedUrl) links.set(q.requestId, data.signedUrl);
  }));

  return (
    <>
      <PageHeader title="Admin" subtitle="SOS alerts, reports, verification and reviews." />
      <Notice error={sp.error} />

      <div className="mb-10"><StatsGrid stats={mod.stats} /></div>
      <div className="mb-10"><SosPanel initial={sos} /></div>
      <div className="mb-10"><ReportsQueue reports={mod.reports} /></div>

      <h2 className="text-lg font-bold mb-3 flex items-center gap-2"><BadgeCheck size={18} className="text-emerald-400" /> Verification requests ({queue.length})</h2>
      {queue.length === 0 ? (
        <EmptyState title="Nothing waiting" body="New requests from tutors appear here." />
      ) : (
        <div className="space-y-3" data-testid="verification-queue">
          {queue.map((q) => (
            <Card key={q.requestId}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/tutors/${q.tutorId}`} className="font-bold text-lg hover:text-emerald-300">{q.tutorName}</Link>
                  <p className="text-sm text-zinc-400">
                    {q.institution ?? 'No university listed'} · {q.kind === 'student_id' ? 'Student ID' : 'Certificate'} · sent {timeAgo(q.createdAt)}
                  </p>
                </div>
                {links.get(q.requestId) ? (
                  <a href={links.get(q.requestId)} target="_blank" rel="noopener noreferrer" className={btnPrimary}>
                    Open document <ExternalLink size={14} />
                  </a>
                ) : (
                  <span className="text-sm text-red-300">Document could not be loaded</span>
                )}
              </div>
              <form action={reviewVerification} className="mt-4 space-y-3">
                <input type="hidden" name="requestId" value={q.requestId} />
                <input name="note" maxLength={500} placeholder="Reason (required if you reject)" aria-label="Reason" className={inputCls} />
                <div className="flex flex-wrap gap-2">
                  <button name="decision" value="approve" className={btnPrimary}>Approve</button>
                  <button name="decision" value="reject" className={btnDanger}>Reject</button>
                </div>
              </form>
            </Card>
          ))}
        </div>
      )}

      <div className="mt-10 space-y-10">
        <SuspendedList users={mod.suspended} />
        <RecentReviews reviews={mod.reviews} />
      </div>
    </>
  );
}
