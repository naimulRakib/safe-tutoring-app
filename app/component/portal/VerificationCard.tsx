import { BadgeCheck, Clock } from 'lucide-react';
import { submitVerification } from '@/lib/portal/actions';
import type { MyVerification } from '@/lib/portal/queries';
import ActionForm from './ActionForm';
import SubmitButton from './SubmitButton';
import { Card, Field, btnPrimary, inputCls, timeAgo } from './ui';

/** "Get verified": upload a student ID or certificate; an admin checks it and gives the verified badge. */
export default function VerificationCard({ verified, latest }: { verified: boolean; latest: MyVerification }) {
  if (verified) {
    return (
      <Card className="border-emerald-500/40">
        <p className="font-bold flex items-center gap-2 text-emerald-300"><BadgeCheck size={18} /> You are verified</p>
        <p className="text-sm text-zinc-400 mt-1">Students see the verified badge next to your name, and it raises your match score.</p>
      </Card>
    );
  }
  if (latest?.status === 'pending') {
    return (
      <Card className="border-amber-500/40" data-testid="verification-pending">
        <p className="font-bold flex items-center gap-2 text-amber-300"><Clock size={18} /> Waiting for review</p>
        <p className="text-sm text-zinc-400 mt-1">You sent your {latest.kind === 'student_id' ? 'student ID' : 'certificate'} {timeAgo(latest.createdAt)}. An admin will check it soon.</p>
      </Card>
    );
  }
  return (
    <Card data-testid="verification-form">
      <h2 className="font-bold">Get verified</h2>
      <p className="text-sm text-zinc-400 mt-1">
        Upload a photo of your university student ID or a certificate. Only you and ScholarGrid admins can see it, and it is never shown to students.
      </p>
      {latest?.status === 'rejected' && (
        <p role="status" className="mt-3 text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
          Your last request was not approved{latest.note ? `: ${latest.note}` : '.'} You can send a new one.
        </p>
      )}
      <ActionForm action={submitVerification} resetOnSuccess className="mt-4 space-y-4">
        <Field label="What are you uploading?">
          <select name="kind" defaultValue="student_id" className={inputCls}>
            <option value="student_id">University student ID</option>
            <option value="certificate">Certificate</option>
          </select>
        </Field>
        <Field label="Photo or PDF (up to 4 MB)">
          <input name="document" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" className={`${inputCls} file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:px-3 file:py-1.5 file:text-sm file:text-white`} />
        </Field>
        <SubmitButton className={btnPrimary}>Send for verification</SubmitButton>
      </ActionForm>
    </Card>
  );
}
