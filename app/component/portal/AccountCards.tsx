import { ShieldOff, Trash2 } from 'lucide-react';
import { deleteMyAccount, unblockUser } from '@/lib/portal/actions';
import ActionForm from './ActionForm';
import SubmitButton from './SubmitButton';
import { Card, Field, btnDanger, btnGhost, inputCls } from './ui';

export function BlockedCard({ blocked }: { blocked: { userId: string; name: string | null }[] }) {
  if (!blocked.length) return null;
  return (
    <Card data-testid="blocked-list">
      <p className="font-bold flex items-center gap-2"><ShieldOff size={17} className="text-zinc-400" /> People you blocked</p>
      <ul className="mt-3 divide-y divide-zinc-800">
        {blocked.map((b) => (
          <li key={b.userId} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="break-words">{b.name ?? 'Someone'}</span>
            <form action={unblockUser}>
              <input type="hidden" name="userId" value={b.userId} /><input type="hidden" name="back" value="/profile" />
              <SubmitButton className={btnGhost}>Unblock</SubmitButton>
            </form>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function DeleteAccountCard() {
  return (
    <Card className="border-red-500/30" data-testid="delete-account">
      <details>
        <summary className="cursor-pointer font-bold flex items-center gap-2 text-red-300"><Trash2 size={17} /> Delete my account</summary>
        <div className="mt-4 space-y-3 text-sm text-zinc-300">
          <p>This cannot be undone. Your name, phone, location, emergency contact, profile details and messages are wiped, and you will not be able to sign in again.</p>
          <p>Agreements you have are ended (the other person is told) and future classes are cancelled. The other person keeps the record of classes held and fees, shown as &ldquo;Deleted user&rdquo;.</p>
          <ActionForm action={deleteMyAccount} className="space-y-3">
            <Field label='Type DELETE to confirm'>
              <input name="confirm" autoComplete="off" required className={`${inputCls} max-w-48`} />
            </Field>
            <SubmitButton className={btnDanger} confirm="Delete your account for good?">Delete my account</SubmitButton>
          </ActionForm>
        </div>
      </details>
    </Card>
  );
}
