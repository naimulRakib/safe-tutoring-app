'use client';

import Link from 'next/link';
import { inviteTutor } from '@/lib/portal/actions';
import ActionForm from './ActionForm';
import SubmitButton from './SubmitButton';
import { Field, btnPrimary, inputCls } from './ui';

/**
 * "Message this tutor": a student picks one of their open requests and writes a
 * first message. That sends an invitation (the tutor then accepts or declines)
 * and opens the chat. Used on the map and on a tutor's profile page.
 */
export default function InviteForm({
  tutorId, tutorName, posts,
}: { tutorId: string; tutorName: string; posts: Array<{ id: string; title: string }> }) {
  if (posts.length === 0) {
    return (
      <div className="text-sm text-zinc-300 space-y-3">
        <p>To message {tutorName}, first post a request describing what you need. The invitation is sent for that request.</p>
        <Link href="/student/posts/new" className={btnPrimary}>Post a request</Link>
      </div>
    );
  }
  return (
    <ActionForm action={inviteTutor} className="space-y-4">
      <input type="hidden" name="tutorId" value={tutorId} />
      <Field label="Which request is this about?">
        <select name="postId" required defaultValue={posts[0].id} className={inputCls}>
          {posts.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      </Field>
      <Field label={`Message to ${tutorName}`} hint="They will see your request and can accept or decline. Your phone number stays private until they accept.">
        <textarea name="message" required rows={4} maxLength={1000} className={inputCls} placeholder="Hello, I'm looking for help with…" />
      </Field>
      <SubmitButton className={btnPrimary}>Send invitation</SubmitButton>
    </ActionForm>
  );
}
