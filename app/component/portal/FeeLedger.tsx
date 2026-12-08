import { Wallet } from 'lucide-react';
import { answerFeePayment, recordFeePayment } from '@/lib/portal/actions';
import type { Agreement, FeeMonth } from '@/lib/portal/queries';
import SubmitButton from './SubmitButton';
import { btnGhost, btnPrimary, inputCls } from './ui';

const METHODS = [['bkash', 'bKash'], ['nagad', 'Nagad'], ['rocket', 'Rocket'], ['cash', 'Cash'], ['bank', 'Bank'], ['other', 'Other']] as const;
const methodName = (m: string | null) => METHODS.find(([v]) => v === m)?.[1] ?? m ?? '';
const taka = (n: number) => `Tk ${n.toLocaleString('en-IN')}`;

function StatusText({ m, iAmStudent }: { m: FeeMonth; iAmStudent: boolean }) {
  if (m.status === 'confirmed') return <span className="text-emerald-300">Received {taka(m.amount!)} ({methodName(m.method)}) ✓</span>;
  if (m.status === 'paid') return <span className="text-amber-200">Marked paid {taka(m.amount!)} ({methodName(m.method)}) · {iAmStudent ? 'waiting for the tutor' : 'please confirm'}</span>;
  if (m.status === 'disputed') return <span className="text-red-300">Tutor says {taka(m.amount!)} was not received</span>;
  return <span className="text-zinc-400">Not paid yet</span>;
}

function PayForm({ g, m, back, label }: { g: Agreement; m: FeeMonth; back: string; label: string }) {
  return (
    <form action={recordFeePayment} className="flex flex-wrap items-center gap-2 mt-2">
      <input type="hidden" name="agreementId" value={g.id} />
      <input type="hidden" name="month" value={m.month} />
      <input type="hidden" name="back" value={back} />
      <input name="amount" type="number" inputMode="numeric" min={1} max={500000} required defaultValue={m.amount ?? g.monthlyFee} aria-label={`Amount for ${m.label}`} className={`${inputCls} w-28`} />
      <select name="method" defaultValue={m.method ?? 'bkash'} aria-label="Paid by" className={`${inputCls} w-28`}>
        {METHODS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
      <SubmitButton className={btnGhost}>{label}</SubmitButton>
    </form>
  );
}

/** Month-by-month fees of one agreement: classes held and whether the fee was paid. No money moves through the app. */
export default function FeeLedger({ g, back }: { g: Agreement; back: string }) {
  if (!g.months.length) return null;
  return (
    <div data-testid="fee-ledger">
      <p className="font-semibold text-sm flex items-center gap-2 mb-2"><Wallet size={15} className="text-emerald-400" /> Monthly fees</p>
      <ul className="divide-y divide-zinc-800 border border-zinc-800 rounded-xl">
        {g.months.map((m) => (
          <li key={m.month} className="p-3 text-sm" data-testid="fee-month" data-month={m.month} data-status={m.status ?? 'due'}>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
              <span className="font-medium">{m.label}</span>
              <span className="text-zinc-400">{m.held} of {m.planned} classes held</span>
            </div>
            <p className="mt-1"><StatusText m={m} iAmStudent={g.iAmStudent} /></p>

            {g.iAmStudent && (m.status === null || m.status === 'disputed') && (
              <PayForm g={g} m={m} back={back} label={m.status === 'disputed' ? 'Mark paid again' : 'I have paid'} />
            )}
            {!g.iAmStudent && m.status === 'paid' && (
              <div className="flex flex-wrap gap-2 mt-2">
                <form action={answerFeePayment}>
                  <input type="hidden" name="paymentId" value={m.paymentId!} /><input type="hidden" name="received" value="yes" /><input type="hidden" name="back" value={back} />
                  <SubmitButton className={btnPrimary}>Received</SubmitButton>
                </form>
                <form action={answerFeePayment}>
                  <input type="hidden" name="paymentId" value={m.paymentId!} /><input type="hidden" name="received" value="no" /><input type="hidden" name="back" value={back} />
                  <SubmitButton className={btnGhost} confirm="Tell the student you did NOT receive this payment?">Not received</SubmitButton>
                </form>
              </div>
            )}
            {!g.iAmStudent && (m.status === null || m.status === 'disputed') && (
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-zinc-400 hover:text-white">Record a payment I received</summary>
                <PayForm g={g} m={m} back={back} label="Record received" />
              </details>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-zinc-500 mt-2">A record you both agree on; the app does not handle the money. A confirmed month is settled.</p>
    </div>
  );
}
