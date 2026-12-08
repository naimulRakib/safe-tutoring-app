import { Flag, ShieldOff } from 'lucide-react';
import { blockUser, reportUser, unblockUser } from '@/lib/portal/actions';
import ActionForm from './ActionForm';
import SubmitButton from './SubmitButton';
import { Field, btnDanger, btnGhost, inputCls } from './ui';

const REASONS: Array<[string, string]> = [
  ['harassment', 'Harassment or threats'], ['inappropriate', 'Inappropriate messages'], ['scam', 'Scam or asking for money'],
  ['fake_profile', 'Fake profile or documents'], ['no_show', 'Did not turn up'], ['other', 'Something else'],
];

/** "Report" and "Block" for another person: in a conversation, or on a tutor's profile. */
export default function SafetyActions({
  userId, name, applicationId, blockedByMe, back, allowBlock = true,
}: { userId: string; name: string; applicationId?: string; blockedByMe?: boolean; back: string; allowBlock?: boolean }) {
  return (
    <details className="text-sm rounded-xl border border-zinc-800 px-4 py-3" data-testid="safety">
      <summary className="cursor-pointer text-zinc-400 hover:text-white flex items-center gap-2"><Flag size={14} /> Report or block {name}</summary>
      <div className="mt-4 space-y-5">
        <ActionForm action={reportUser} className="space-y-3">
          <input type="hidden" name="userId" value={userId} />
          {applicationId && <input type="hidden" name="applicationId" value={applicationId} />}
          <Field label="What happened?">
            <select name="reason" required defaultValue="" className={inputCls}>
              <option value="" disabled>Choose a reason</option>
              {REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Details (optional, only admins see them)">
            <textarea name="details" rows={2} maxLength={1000} className={inputCls} />
          </Field>
          <SubmitButton className={btnGhost}><Flag size={14} /> Send report</SubmitButton>
        </ActionForm>

        {allowBlock && (
          <div className="border-t border-zinc-800 pt-4">
            {blockedByMe ? (
              <form action={unblockUser}>
                <input type="hidden" name="userId" value={userId} /><input type="hidden" name="back" value={back} />
                <SubmitButton className={btnGhost}>Unblock {name}</SubmitButton>
              </form>
            ) : (
              <form action={blockUser}>
                <input type="hidden" name="userId" value={userId} /><input type="hidden" name="back" value={back} />
                <p className="text-xs text-zinc-500 mb-2">Blocking stops all messages, applications, invitations and new terms between you. They are not told.</p>
                <SubmitButton className={btnDanger} confirm={`Block ${name}? You will not be able to message each other.`}><ShieldOff size={14} /> Block {name}</SubmitButton>
              </form>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
