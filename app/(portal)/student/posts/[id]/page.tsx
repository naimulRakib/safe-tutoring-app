import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BadgeCheck, MessageSquare, Phone } from 'lucide-react';
import { requirePage } from '@/lib/portal/session';
import { getMyPost } from '@/lib/portal/queries';
import { acceptApplication, closePost, rejectApplication, withdrawApplication } from '@/lib/portal/actions';
import { CLASS_LEVEL_LABEL, GENDER_LABEL, budget } from '@/lib/portal/labels';
import { Card, Notice, Pill, StatusBadge, Stars, btnDanger, btnGhost, btnPrimary, timeAgo } from '@/app/component/portal/ui';
import SubmitButton from '@/app/component/portal/SubmitButton';
import TutorCardView from '@/app/component/portal/TutorCardView';

export default async function StudentPostPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePage('student');
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const data = await getMyPost(user.id, id);
  if (!data) notFound();
  const { post, applications, matching } = data;
  const back = `/student/posts/${post.id}`;
  const isOpen = post.status === 'open';

  return (
    <div className="space-y-8">
      <Notice error={sp.error} />

      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-black tracking-tight break-words min-w-0">{post.title}</h1>
            <p className="text-zinc-400 text-sm mt-1">
              {post.areaName} · {CLASS_LEVEL_LABEL[post.classLevel as keyof typeof CLASS_LEVEL_LABEL]} · {post.daysPerWeek} days/week · {budget(post.budgetMin, post.budgetMax)} · posted {timeAgo(post.createdAt)}
            </p>
          </div>
          <StatusBadge status={post.status} />
        </div>
        <div className="flex flex-wrap gap-1.5 mt-3">
          {post.subjectNames.map((s) => <Pill key={s}>{s}</Pill>)}
          {post.tutorGender && <Pill>{GENDER_LABEL[post.tutorGender as keyof typeof GENDER_LABEL]} tutor preferred</Pill>}
        </div>
        {post.details && <p className="text-sm text-zinc-300 mt-4 whitespace-pre-wrap">{post.details}</p>}
        {isOpen && (
          <form action={closePost} className="mt-5">
            <input type="hidden" name="postId" value={post.id} />
            <SubmitButton className={btnDanger} confirm="Close this request? Anyone still waiting will be told they were not selected.">
              Close request
            </SubmitButton>
          </form>
        )}
      </Card>

      <section>
        <h2 className="text-lg font-bold mb-3">Applications ({applications.length})</h2>
        {applications.length === 0 ? (
          <Card><p className="text-sm text-zinc-400">No one has applied yet. Matching tutors can see this request in their feed — check back soon.</p></Card>
        ) : (
          <div className="space-y-3">
            {applications.map((a) => (
              <Card key={a.id} className={a.status === 'accepted' ? 'border-emerald-500/50' : ''}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/tutors/${a.tutorId}`} className="font-bold text-lg hover:text-emerald-300 flex items-center gap-1.5">
                      {a.tutorName ?? 'Tutor'}
                      {a.isVerified && <BadgeCheck size={16} className="text-emerald-400" aria-label="Verified" />}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-3 text-xs text-zinc-400 mt-0.5">
                      {a.institution && <span>{a.institution}</span>}
                      <Stars rating={a.avgRating} count={a.reviewCount} />
                      <span>{a.initiatedBy === 'student' ? 'you invited them' : 'applied'} {timeAgo(a.createdAt)}</span>
                    </div>
                  </div>
                  <StatusBadge status={a.status} />
                </div>

                {a.message && <p className="text-sm text-zinc-300 mt-3 whitespace-pre-wrap">&ldquo;{a.message}&rdquo;</p>}

                {a.status === 'accepted' && a.phone && (
                  <p className="mt-3 flex items-center gap-2 text-sm text-emerald-300"><Phone size={14} /> {a.phone}</p>
                )}

                <div className="flex flex-wrap gap-2 mt-4">
                  {(a.status === 'pending' || a.status === 'accepted') && (
                    <Link href={`/chat/${a.id}`} className={btnGhost}><MessageSquare size={15} /> {a.status === 'accepted' ? 'Open chat' : 'Message'}</Link>
                  )}
                  {a.status === 'pending' && isOpen && a.initiatedBy === 'student' && (
                    <form action={withdrawApplication}>
                      <input type="hidden" name="applicationId" value={a.id} />
                      <input type="hidden" name="back" value={back} />
                      <SubmitButton className={btnGhost} confirm="Withdraw this invitation?">Withdraw invitation</SubmitButton>
                    </form>
                  )}
                  {a.status === 'pending' && isOpen && a.initiatedBy === 'tutor' && (
                    <>
                      <form action={acceptApplication}>
                        <input type="hidden" name="applicationId" value={a.id} />
                        <input type="hidden" name="back" value={back} />
                        <SubmitButton className={btnPrimary} confirm="Accept this tutor? Other applicants will be marked as not selected and this request will close.">
                          Accept tutor
                        </SubmitButton>
                      </form>
                      <form action={rejectApplication}>
                        <input type="hidden" name="applicationId" value={a.id} />
                        <input type="hidden" name="back" value={back} />
                        <SubmitButton className={btnGhost}>Not interested</SubmitButton>
                      </form>
                    </>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {isOpen && matching.length > 0 && (
        <section>
          <h2 className="text-lg font-bold">Tutors who match this request</h2>
          <p className="text-sm text-zinc-400 mb-3">They can see your request in their feed. Open a profile to learn more.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {matching.slice(0, 6).map((t) => <TutorCardView key={t.tutorId} tutor={t} />)}
          </div>
        </section>
      )}
    </div>
  );
}
