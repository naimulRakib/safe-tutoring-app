import { CalendarDays, FileSignature, Handshake } from 'lucide-react';
import { acceptAgreement, declineAgreement, endAgreement, proposeAgreement } from '@/lib/portal/actions';
import type { Agreement } from '@/lib/portal/queries';
import { classTime, nowDhakaInput } from '@/lib/portal/time';
import ActionForm from './ActionForm';
import FeeLedger from './FeeLedger';
import SubmitButton from './SubmitButton';
import { Card, Field, btnDanger, btnGhost, btnPrimary, inputCls } from './ui';

// The Bangladesh week starts on Saturday. Values are Postgres day numbers (0 = Sunday).
const WEEK = [
  { n: 6, short: 'Sat' }, { n: 0, short: 'Sun' }, { n: 1, short: 'Mon' }, { n: 2, short: 'Tue' },
  { n: 3, short: 'Wed' }, { n: 4, short: 'Thu' }, { n: 5, short: 'Fri' },
];
const taka = (n: number) => `Tk ${n.toLocaleString('en-IN')}`;
const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
const dayList = (days: number[]) => WEEK.filter((d) => days.includes(d.n)).map((d) => d.short).join(', ');
const longDate = (ymd: string) =>
  new Date(`${ymd}T00:00:00+06:00`).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric' });

/** The agreed (or proposed) terms, as a short list. */
function Terms({ g }: { g: Agreement }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm" data-testid="agreement-terms">
      <dt className="text-zinc-400">Monthly fee</dt><dd className="font-semibold">{taka(g.monthlyFee)}</dd>
      <dt className="text-zinc-400">Days</dt><dd>{dayList(g.days)} ({g.days.length}/week)</dd>
      <dt className="text-zinc-400">Time</dt><dd>{clock(g.classTime)} · {g.durationMinutes} min</dd>
      <dt className="text-zinc-400">Starts</dt><dd>{longDate(g.startDate)}</dd>
      {g.notes && <><dt className="text-zinc-400">Notes</dt><dd className="break-words">{g.notes}</dd></>}
    </dl>
  );
}

function ProposeForm({ applicationId, from, submitLabel }: { applicationId: string; from?: Agreement; submitLabel: string }) {
  const today = nowDhakaInput().slice(0, 10);
  return (
    <ActionForm action={proposeAgreement} className="space-y-4">
      <input type="hidden" name="applicationId" value={applicationId} />
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Monthly fee (taka)">
          <input name="fee" type="number" inputMode="numeric" required min={500} max={200000} step={100} placeholder="e.g. 5000" defaultValue={from?.monthlyFee} className={inputCls} />
        </Field>
        <Field label="Starts on">
          <input name="start" type="date" required min={today} defaultValue={from && from.startDate >= today ? from.startDate : today} className={inputCls} />
        </Field>
      </div>
      <fieldset>
        <legend className="text-sm font-medium text-zinc-300 mb-2">Days of the week</legend>
        <div className="flex flex-wrap gap-2">
          {WEEK.map((d) => (
            <label key={d.n} className="cursor-pointer">
              <input type="checkbox" name="days" value={d.n} defaultChecked={from?.days.includes(d.n)} className="peer sr-only" />
              <span className="inline-block px-3 py-2 rounded-lg border border-zinc-700 text-sm peer-checked:bg-emerald-500 peer-checked:text-black peer-checked:border-emerald-500 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-400">{d.short}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Class time (Bangladesh)">
          <input name="time" type="time" required defaultValue={from?.classTime ?? '17:00'} className={inputCls} />
        </Field>
        <Field label="How long">
          <select name="duration" defaultValue={String(from?.durationMinutes ?? 60)} className={inputCls}>
            {[30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
        </Field>
      </div>
      <Field label="Notes (optional)">
        <textarea name="notes" rows={2} maxLength={500} defaultValue={from?.notes ?? ''} placeholder="e.g. Maths and Physics; fee paid by the 5th of each month" className={inputCls} />
      </Field>
      <SubmitButton className={btnPrimary}>{submitLabel}</SubmitButton>
    </ActionForm>
  );
}

function Hidden({ g, back }: { g: Agreement; back: string }) {
  return (<><input type="hidden" name="agreementId" value={g.id} /><input type="hidden" name="back" value={back} /></>);
}

/**
 * The tuition agreement inside a conversation (tutor already accepted).
 * `agreements` are this conversation's, newest first.
 */
export default function AgreementCard({
  agreements, applicationId, partnerName, back,
}: { agreements: Agreement[]; applicationId: string; partnerName: string; back: string }) {
  const open = agreements.find((g) => g.status === 'proposed' || g.status === 'active');
  const lastEnded = agreements.find((g) => g.status === 'ended');

  if (open?.status === 'active') {
    return (
      <Card data-testid="agreement" data-status="active" className="space-y-4 border-emerald-500/40">
        <p className="font-bold flex items-center gap-2"><Handshake size={18} className="text-emerald-400" /> Agreed tuition</p>
        <Terms g={open} />
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <p data-testid="agreement-month">This month: <b>{open.heldThisMonth}</b> of {open.plannedThisMonth} classes held</p>
          {open.nextClassAt && <p className="flex items-center gap-1.5 text-zinc-300"><CalendarDays size={14} /> Next: {classTime(open.nextClassAt)}</p>}
        </div>
        <p className="text-xs text-zinc-500">Classes are put on the calendar automatically, 4 weeks ahead. Each one still uses the check-in code.</p>
        <FeeLedger g={open} back={back} />
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-400 hover:text-white">End this agreement</summary>
          <form action={endAgreement} className="mt-3 space-y-3">
            <Hidden g={open} back={back} />
            <Field label="Reason (shown to both of you)">
              <input name="reason" maxLength={300} placeholder="e.g. Exams are over" className={inputCls} />
            </Field>
            <SubmitButton className={btnDanger} confirm="End this agreement? Future classes from it will be cancelled.">End agreement</SubmitButton>
          </form>
        </details>
      </Card>
    );
  }

  if (open?.status === 'proposed' && open.proposedByMe) {
    return (
      <Card data-testid="agreement" data-status="proposed-by-me" className="space-y-4">
        <p className="font-bold flex items-center gap-2"><FileSignature size={18} className="text-amber-300" /> Your proposed terms</p>
        <Terms g={open} />
        <p className="text-sm text-amber-200">Waiting for {partnerName} to accept.</p>
        <form action={endAgreement}>
          <Hidden g={open} back={back} />
          <SubmitButton className={btnGhost} confirm="Take back these terms?">Take back</SubmitButton>
        </form>
      </Card>
    );
  }

  if (open?.status === 'proposed') {
    return (
      <Card data-testid="agreement" data-status="proposed-to-me" className="space-y-4 border-amber-500/40">
        <p className="font-bold flex items-center gap-2"><FileSignature size={18} className="text-amber-300" /> {partnerName} proposed these terms</p>
        <Terms g={open} />
        <div className="flex flex-wrap gap-2">
          <form action={acceptAgreement}>
            <Hidden g={open} back={back} />
            <SubmitButton className={btnPrimary} confirm="Accept these terms? The weekly classes will be put on the calendar.">Accept terms</SubmitButton>
          </form>
          <form action={declineAgreement}>
            <Hidden g={open} back={back} />
            <SubmitButton className={btnGhost}>Decline</SubmitButton>
          </form>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-zinc-400 hover:text-white">Suggest different terms</summary>
          <div className="mt-4"><ProposeForm applicationId={applicationId} from={open} submitLabel="Send my terms instead" /></div>
        </details>
      </Card>
    );
  }

  return (
    <Card data-testid="agreement" data-status="none" className="space-y-4">
      <div>
        <p className="font-bold flex items-center gap-2"><Handshake size={18} className="text-emerald-400" /> Agree the terms</p>
        <p className="text-xs text-zinc-500 mt-1">
          Put the fee and schedule in writing. {partnerName} accepts or suggests changes; once agreed, the classes go on the calendar by themselves.
        </p>
      </div>
      {agreements[0]?.status === 'declined' && (
        <p className="text-xs text-zinc-400 border border-zinc-800 rounded-lg px-3 py-2">
          {agreements[0].proposedByMe ? `${partnerName} declined your last terms.` : 'You declined the last terms.'} You can send new ones below.
        </p>
      )}
      {lastEnded && (
        <p className="text-xs text-zinc-400 border border-zinc-800 rounded-lg px-3 py-2">
          Previous agreement ({taka(lastEnded.monthlyFee)}/month) ended{lastEnded.endedByMe ? ' by you' : ` by ${partnerName}`}
          {lastEnded.endReason ? `: “${lastEnded.endReason}”` : '.'}
        </p>
      )}
      <ProposeForm applicationId={applicationId} from={lastEnded} submitLabel="Send terms" />
      {lastEnded && lastEnded.months.length > 0 && (
        <details className="text-sm border-t border-zinc-800 pt-3">
          <summary className="cursor-pointer text-zinc-400 hover:text-white">Fees of the previous agreement</summary>
          <div className="mt-3"><FeeLedger g={lastEnded} back={back} /></div>
        </details>
      )}
    </Card>
  );
}
