import Link from 'next/link';
import { MessageSquare } from 'lucide-react';
import { requirePage } from '@/lib/portal/session';
import { listMyApplications } from '@/lib/portal/queries';
import { withdrawApplication } from '@/lib/portal/actions';
import { CLASS_LEVEL_LABEL } from '@/lib/portal/labels';
import { Card, EmptyState, Notice, PageHeader, StatusBadge, btnGhost, timeAgo } from '@/app/component/portal/ui';
import SubmitButton from '@/app/component/portal/SubmitButton';

export default async function MyApplicationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePage('tutor');
  const sp = await searchParams;
  const apps = await listMyApplications(user.id);

  return (
    <>
      <PageHeader title="My applications" subtitle="Follow up with students who haven't answered yet, and chat with the ones who accepted you." />
      <Notice error={sp.error} />
      {apps.length === 0 ? (
        <EmptyState title="You haven't applied yet" body="Browse requests that match your subjects and apply to the ones you like." href="/tutor" cta="See requests" />
      ) : (
        <div className="space-y-3">
          {apps.map((a) => (
            <Card key={a.id} className={a.status === 'accepted' ? 'border-emerald-500/50' : ''}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/tutor/posts/${a.postId}`} className="font-bold text-lg hover:text-emerald-300">{a.postTitle}</Link>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {a.areaName} · {CLASS_LEVEL_LABEL[a.classLevel as keyof typeof CLASS_LEVEL_LABEL]} · applied {timeAgo(a.createdAt)}
                  </p>
                </div>
                <StatusBadge status={a.status} />
              </div>
              <div className="flex flex-wrap gap-2 mt-4">
                {(a.status === 'pending' || a.status === 'accepted') && (
                  <Link href={`/chat/${a.id}`} className={btnGhost}><MessageSquare size={15} /> {a.status === 'accepted' ? 'Open chat' : 'Message'}</Link>
                )}
                {a.status === 'pending' && (
                  <form action={withdrawApplication}>
                    <input type="hidden" name="applicationId" value={a.id} />
                    <input type="hidden" name="back" value="/tutor/applications" />
                    <SubmitButton className={btnGhost} confirm="Withdraw this application?">Withdraw</SubmitButton>
                  </form>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
