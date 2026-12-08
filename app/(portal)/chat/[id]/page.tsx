import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, BadgeCheck, Phone, Send } from 'lucide-react';
import { requirePage } from '@/lib/portal/session';
import { getChat, myClassesAndAgreements } from '@/lib/portal/queries';
import { acceptApplication, rejectApplication, sendMessage, submitReview } from '@/lib/portal/actions';
import { Card, Field, Notice, StatusBadge, btnGhost, btnPrimary, inputCls } from '@/app/component/portal/ui';
import SubmitButton from '@/app/component/portal/SubmitButton';
import ActionForm from '@/app/component/portal/ActionForm';
import AutoRefresh from '@/app/component/portal/AutoRefresh';
import ClassesPanel from '@/app/component/portal/ClassesPanel';
import AgreementCard from '@/app/component/portal/AgreementCard';
import SafetyActions from '@/app/component/portal/SafetyActions';
import { serverNow } from '@/lib/portal/time';

const time = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default async function ChatPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePage();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const chat = await getChat(user.id, id);
  if (!chat) notFound();

  const iAmStudent = user.id === chat.studentId;
  const accepted = chat.status === 'accepted';
  const { classes, agreements } = accepted
    ? await myClassesAndAgreements(user.id, chat.applicationId)
    : { classes: [], agreements: [] };
  // An agreement fills the calendar 4 weeks ahead; here show what matters now, the rest is on /classes.
  const now = serverNow();
  const isUpcoming = (c: (typeof classes)[number]) => (c.status === 'scheduled' || c.status === 'in_progress') && new Date(c.endsAt).getTime() + 3600_000 >= now;
  const shownClasses = [...classes.filter((c) => !isUpcoming(c)).slice(-3), ...classes.filter(isUpcoming).slice(0, 4)];
  const hiddenClasses = classes.length - shownClasses.length;
  const backHref = iAmStudent ? `/student/posts/${chat.postId}` : '/tutor/applications';
  // Whoever did NOT start the conversation answers it: a student answers a tutor's application,
  // a tutor answers a student's invitation.
  const iMustAnswer = chat.status === 'pending' && (chat.initiatedBy === 'tutor' ? iAmStudent : !iAmStudent);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <AutoRefresh seconds={6} />
      <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white">
        <ArrowLeft size={14} /> {iAmStudent ? 'Back to request' : 'My applications'}
      </Link>

      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-1.5 break-words">
              {chat.otherName}
              {chat.otherIsVerified && <BadgeCheck size={18} className="text-emerald-400" aria-label="Verified" />}
            </h1>
            <p className="text-sm text-zinc-400 mt-0.5">About: {chat.postTitle}</p>
          </div>
          <StatusBadge status={chat.status} />
        </div>
        {chat.status === 'accepted' && chat.otherPhone && (
          <p className="mt-3 flex items-center gap-2 text-sm text-emerald-300"><Phone size={14} /> {chat.otherPhone}</p>
        )}
        {iMustAnswer && (
          <div className="mt-4 flex flex-wrap gap-2" data-testid="answer-buttons">
            <form action={acceptApplication}>
              <input type="hidden" name="applicationId" value={chat.applicationId} />
              <input type="hidden" name="back" value={`/chat/${chat.applicationId}`} />
              <SubmitButton className={btnPrimary} confirm={iAmStudent ? 'Accept this tutor? Other applicants will be marked as not selected and this request will close.' : 'Accept this invitation? The request will close and you will see each other\'s phone numbers.'}>
                {iAmStudent ? 'Accept tutor' : 'Accept invitation'}
              </SubmitButton>
            </form>
            <form action={rejectApplication}>
              <input type="hidden" name="applicationId" value={chat.applicationId} />
              <input type="hidden" name="back" value={`/chat/${chat.applicationId}`} />
              <SubmitButton className={btnGhost}>Decline</SubmitButton>
            </form>
          </div>
        )}
        {chat.status === 'pending' && (
          <p className="text-xs text-zinc-500 mt-3">
            Phone numbers are shared only after the student accepts. Keep contact details out of the chat until then.
          </p>
        )}
      </Card>

      <Notice error={sp.error} />

      <div className="space-y-2 min-h-40">
        {chat.messages.length === 0 && <p className="text-center text-sm text-zinc-500 py-10">No messages yet. Say hello!</p>}
        {chat.messages.map((m) => {
          const mine = m.senderId === user.id;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${mine ? 'bg-emerald-500 text-black rounded-br-md' : 'bg-zinc-800 text-white rounded-bl-md'}`}>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={`text-[10px] mt-1 ${mine ? 'text-black/75' : 'text-zinc-500'}`}>{time(m.createdAt)}</p>
              </div>
            </div>
          );
        })}
      </div>

      {chat.canChat ? (
        <ActionForm action={sendMessage} resetOnSuccess className="sticky bottom-4">
          <input type="hidden" name="applicationId" value={chat.applicationId} />
          <div className="flex gap-2 items-end">
            <textarea name="body" required rows={2} maxLength={2000} placeholder="Type a message…" aria-label="Message" className={`${inputCls} resize-none bg-zinc-900`} />
            <SubmitButton className={btnPrimary}><Send size={16} aria-hidden /><span className="sr-only">Send message</span></SubmitButton>
          </div>
        </ActionForm>
      ) : (
        <p className="text-center text-sm text-zinc-500" data-testid="chat-closed">
          {chat.blockedByMe ? `You blocked ${chat.otherName}. Unblock them below to talk again.`
            : (chat.status === 'pending' || chat.status === 'accepted') ? 'You cannot message this person.'
            : 'This conversation is closed.'}
        </p>
      )}

      {accepted && (
        <section className="pt-2">
          <h2 className="font-bold mb-3">Agreement</h2>
          <AgreementCard agreements={agreements} applicationId={chat.applicationId} partnerName={chat.otherName ?? 'The other person'} back={`/chat/${chat.applicationId}`} />
        </section>
      )}

      {accepted && (
        <section className="pt-2">
          <h2 className="font-bold mb-3">Classes</h2>
          <ClassesPanel classes={shownClasses} back={`/chat/${chat.applicationId}`} applicationId={chat.applicationId} />
          {hiddenClasses > 0 && (
            <p className="text-sm text-zinc-400 mt-3"><Link href="/classes" className="underline hover:text-white">See all {classes.length} classes</Link> on My classes.</p>
          )}
        </section>
      )}

      {chat.review && (
        <Card>
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">Review</p>
          <p className="text-amber-300 font-semibold">{'★'.repeat(chat.review.rating)}<span className="text-zinc-700">{'★'.repeat(5 - chat.review.rating)}</span></p>
          {chat.review.comment && <p className="text-sm text-zinc-300 mt-1">{chat.review.comment}</p>}
        </Card>
      )}

      {chat.canReview && (
        <ActionForm action={submitReview}>
          <Card className="space-y-4 border-emerald-500/40">
            <input type="hidden" name="applicationId" value={chat.applicationId} />
            <p className="font-bold">How was {chat.otherName}?</p>
            <Field label="Rating">
              <select name="rating" required defaultValue="" className={inputCls}>
                <option value="" disabled>Choose 1–5</option>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)} ({n})</option>)}
              </select>
            </Field>
            <Field label="Comment (optional)"><textarea name="comment" rows={3} maxLength={1000} className={inputCls} /></Field>
            <SubmitButton className={btnPrimary} confirm="Submit review? You can't change it afterwards.">Submit review</SubmitButton>
          </Card>
        </ActionForm>
      )}
      <SafetyActions userId={chat.otherId} name={chat.otherName} applicationId={chat.applicationId} blockedByMe={chat.blockedByMe} back={`/chat/${chat.applicationId}`} />
    </div>
  );
}
