import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BadgeCheck, GraduationCap, MapPin } from 'lucide-react';
import { getAuthUser } from '@/lib/auth';
import { getTutorProfile, myOpenPosts } from '@/lib/portal/queries';
import { requireUser } from '@/lib/auth';
import InviteForm from '@/app/component/portal/InviteForm';
import SafetyActions from '@/app/component/portal/SafetyActions';
import { GENDER_LABEL, budget } from '@/lib/portal/labels';
import { Card, Pill, Stars, btnPrimary, timeAgo } from '@/app/component/portal/ui';

export default async function TutorProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const viewer = await getAuthUser();
  const data = await getTutorProfile(viewer?.id ?? null, id);
  if (!data) notFound();
  const { tutor, reviews } = data;

  // A signed-in student can message the tutor from here (an invitation to one of their open requests).
  const me = viewer ? await requireUser().catch(() => null) : null;
  const canInvite = me?.role === 'student' && tutor.isAvailable;
  const myPosts = canInvite ? await myOpenPosts(me!.id) : [];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <h1 className="text-2xl font-black tracking-tight flex items-center gap-2 break-words">
          {tutor.fullName}
          {tutor.isVerified && <BadgeCheck className="text-emerald-400" size={22} aria-label="Verified" />}
        </h1>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-400 mt-1">
          {tutor.areaName && <span className="flex items-center gap-1"><MapPin size={14} />{tutor.areaName}</span>}
          {tutor.institution && <span className="flex items-center gap-1"><GraduationCap size={14} />{tutor.institution}</span>}
          {tutor.gender && <span>{GENDER_LABEL[tutor.gender as keyof typeof GENDER_LABEL]}</span>}
          {tutor.experienceYears != null && <span>{tutor.experienceYears} yrs experience</span>}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Stars rating={tutor.avgRating} count={tutor.reviewCount} />
          {tutor.classesTaught > 0 && <span className="text-xs text-zinc-400">{tutor.classesTaught} class{tutor.classesTaught === 1 ? '' : 'es'} taught on ScholarGrid</span>}
        </div>
        {tutor.bio && <p className="text-sm text-zinc-300 mt-4 whitespace-pre-wrap">{tutor.bio}</p>}
        <div className="flex flex-wrap gap-1.5 mt-4">{tutor.subjectNames.map((s) => <Pill key={s}>{s}</Pill>)}</div>
        <p className="text-sm text-zinc-400 mt-4">Fee: <span className="text-white font-semibold">{budget(tutor.rateMin, tutor.rateMax)}</span> / month</p>
        {!tutor.isAvailable && <p className="text-sm text-amber-300 mt-3">Not taking new students right now.</p>}
        {!viewer && <div className="mt-5"><Link href="/signup" className={btnPrimary}>Sign up to post a request</Link></div>}
        {canInvite && (
          <div className="mt-5 border-t border-zinc-800 pt-5">
            <h2 className="font-bold mb-3">Message {tutor.fullName}</h2>
            <InviteForm tutorId={tutor.tutorId} tutorName={tutor.fullName} posts={myPosts} />
          </div>
        )}
      </Card>

      <section>
        <h2 className="text-lg font-bold mb-3">Reviews</h2>
        {reviews.length === 0 ? (
          <Card><p className="text-sm text-zinc-400">No reviews yet.</p></Card>
        ) : (
          <div className="space-y-3">
            {reviews.map((r, i) => (
              <Card key={i}>
                <div className="flex items-center justify-between">
                  <span className="text-amber-300 font-semibold">{'★'.repeat(r.rating)}<span className="text-zinc-700">{'★'.repeat(5 - r.rating)}</span></span>
                  <span className="text-xs text-zinc-500">{timeAgo(r.createdAt)}</span>
                </div>
                {r.comment && <p className="text-sm text-zinc-300 mt-2">{r.comment}</p>}
              </Card>
            ))}
          </div>
        )}
      </section>

      {me && me.id !== tutor.tutorId && (
        <SafetyActions userId={tutor.tutorId} name={tutor.fullName ?? 'this tutor'} back={`/tutors/${tutor.tutorId}`} allowBlock={me.role === 'student'} />
      )}
    </div>
  );
}
