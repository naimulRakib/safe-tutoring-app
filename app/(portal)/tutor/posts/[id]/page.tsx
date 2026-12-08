import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MessageSquare } from 'lucide-react';
import { requirePage } from '@/lib/portal/session';
import { getMyProfile, getPostForTutor } from '@/lib/portal/queries';
import { applyToPost } from '@/lib/portal/actions';
import { Card, Field, Notice, StatusBadge, btnGhost, btnPrimary, inputCls } from '@/app/component/portal/ui';
import SubmitButton from '@/app/component/portal/SubmitButton';
import ActionForm from '@/app/component/portal/ActionForm';
import PostSummary from '@/app/component/portal/PostSummary';

export default async function TutorPostPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePage('tutor');
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [post, me] = await Promise.all([getPostForTutor(user.id, id), getMyProfile(user.id)]);
  if (!post) notFound();

  const profileDone = Boolean(me?.fullName && me.areaId);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Notice error={sp.error} />
      <Card>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-black tracking-tight break-words min-w-0">{post.title}</h1>
          <StatusBadge status={post.status} />
        </div>
        <PostSummary post={post} />
        {post.details && <p className="text-sm text-zinc-300 mt-4 whitespace-pre-wrap">{post.details}</p>}
        <p className="text-xs text-zinc-500 mt-4">
          The student&apos;s name and phone number stay private until they accept you.
        </p>
      </Card>

      {post.myApplicationId ? (
        <Card className="flex items-center justify-between gap-3">
          <div>
            <p className="font-bold">You applied to this request</p>
            <p className="text-sm text-zinc-400 mt-0.5"><StatusBadge status={post.myApplicationStatus ?? 'pending'} /></p>
          </div>
          <Link href={`/chat/${post.myApplicationId}`} className={btnGhost}><MessageSquare size={15} /> Open chat</Link>
        </Card>
      ) : post.status === 'open' ? (
        profileDone ? (
          <ActionForm action={applyToPost}>
            <Card className="space-y-4">
              <input type="hidden" name="postId" value={post.postId} />
              <Field label="Message to the student" hint="Introduce yourself briefly: your experience and how you'd teach this.">
                <textarea name="message" rows={5} maxLength={1000} className={inputCls} />
              </Field>
              <SubmitButton className={btnPrimary}>Apply for this request</SubmitButton>
            </Card>
          </ActionForm>
        ) : (
          <Card className="border-amber-500/40">
            <p className="text-sm text-amber-200">
              Complete your profile (name and area) before applying so the student knows who you are.{' '}
              <Link href="/profile" className="underline font-semibold">Go to profile</Link>
            </p>
          </Card>
        )
      ) : (
        <Card><p className="text-sm text-zinc-400">This request is closed.</p></Card>
      )}
    </div>
  );
}
