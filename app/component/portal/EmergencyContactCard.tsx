import { setEmergencyContact } from '@/lib/portal/actions';
import ActionForm from './ActionForm';
import SubmitButton from './SubmitButton';
import { Card, Field, btnGhost, inputCls } from './ui';

/** Someone admins can reach if this person ever presses SOS. Private: nobody else can read it, not even the person you are connected to. */
export default function EmergencyContactCard({ contact }: { contact: { name: string; phone: string } | null }) {
  return (
    <Card data-testid="emergency-card">
      <h2 className="font-bold">Emergency contact</h2>
      <p className="text-sm text-zinc-400 mt-1">
        Someone you trust, such as a parent or sibling. Only you and ScholarGrid admins (if you press SOS) can see this.
      </p>
      <ActionForm action={setEmergencyContact} className="mt-4 space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Their name"><input name="contactName" defaultValue={contact?.name ?? ''} required minLength={2} maxLength={80} className={inputCls} /></Field>
          <Field label="Their phone"><input name="contactPhone" defaultValue={contact?.phone ?? ''} inputMode="tel" required placeholder="01712345678" className={inputCls} /></Field>
        </div>
        <SubmitButton className={btnGhost}>{contact ? 'Update emergency contact' : 'Save emergency contact'}</SubmitButton>
      </ActionForm>
    </Card>
  );
}
