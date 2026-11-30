import Link from 'next/link';
import { requirePage } from '@/lib/portal/session';
import { getMyProfile, tutorFeed } from '@/lib/portal/queries';
import { Card, EmptyState, Notice, PageHeader, btnGhost } from '@/app/component/portal/ui';
import PostSummary from '@/app/component/portal/PostSummary';

export default async function TutorFeedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePage('tutor');
  const sp = await searchParams;
  const [me, posts] = await Promise.all([getMyProfile(user.id), tutorFeed(user.id)]);
  const hasSubjects = (me?.subjectIds.length ?? 0) > 0;

  return (
    <>
      <PageHeader
        title="Tuition requests for you"
        subtitle="Requests that need a subject you teach. Same-area requests come first."
      />
      <Notice error={sp.error} />

      {!hasSubjects && (
        <Card className="mb-6 border-amber-500/40">
          <p className="text-sm text-amber-200">
            You haven&apos;t chosen the subjects you teach, so you&apos;re seeing every open request.{' '}
            <Link href="/profile" className="underline font-semibold">Add your subjects</Link> to see only the ones that fit.
          </p>
        </Card>
      )}

      {posts.length === 0 ? (
        <EmptyState
          title="No new requests right now"
          body="New requests appear here as students post them. Make sure your subjects and area are up to date."
          href="/profile"
          cta="Update my profile"
        />
      ) : (
        <div className="space-y-3">
          {posts.map((p) => (
            <Card key={p.postId}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-lg flex flex-wrap items-center gap-2">
                    {p.title}
                    {p.score != null && (
                      <span className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap">{p.score}% match</span>
                    )}
                  </p>
                  <PostSummary post={p} />
                  {p.reasons && p.reasons.length > 0 && <p className="text-xs text-zinc-400 mt-2">{p.reasons.join(' · ')}</p>}
                </div>
                <Link href={`/tutor/posts/${p.postId}`} className={btnGhost}>View &amp; apply</Link>
              </div>
              <p className="text-xs text-zinc-500 mt-3">
                {p.applicationCount === 0 ? 'Be the first to apply' : `${p.applicationCount} tutor${p.applicationCount > 1 ? 's have' : ' has'} applied`}
              </p>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
