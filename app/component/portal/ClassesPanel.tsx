import { CalendarClock, CheckCircle2, KeyRound } from 'lucide-react';
import { cancelClass, checkInClass, completeClass, scheduleClass, startClass } from '@/lib/portal/actions';
import type { ClassSession } from '@/lib/portal/queries';
import { classTime, nowDhakaInput, serverNow } from '@/lib/portal/time';
import ActionForm from './ActionForm';
import SubmitButton from './SubmitButton';
import { Card, Field, Pill, btnDanger, btnGhost, btnPrimary, inputCls } from './ui';

const STATUS: Record<string, { label: string; tone: string }> = {
  scheduled: { label: 'Scheduled', tone: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  in_progress: { label: 'In progress', tone: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  completed: { label: 'Completed', tone: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  cancelled: { label: 'Cancelled', tone: 'bg-zinc-700/30 text-zinc-400 border-zinc-600/40' },
  missed: { label: 'Missed', tone: 'bg-red-500/15 text-red-300 border-red-500/30' },
};

/** A class nobody checked in to, whose time has passed. (Worked out when shown; nothing to store.) */
const effectiveStatus = (c: ClassSession, now: number) =>
  c.status === 'scheduled' && new Date(c.endsAt).getTime() < now ? 'missed'
  : c.status === 'in_progress' && !c.checkedInAt && new Date(c.endsAt).getTime() + 3600_000 < now ? 'missed'
  : c.status;

function ClassCard({ c, back, now }: { c: ClassSession; back: string; now: number }) {
  const status = effectiveStatus(c, now);
  const tone = STATUS[status];
  const start = new Date(c.scheduledAt).getTime();
  const end = new Date(c.endsAt).getTime();
  const canStartNow = now >= start - 30 * 60000 && now <= end + 60 * 60000;
  const live = (c.status === 'scheduled' || c.status === 'in_progress') && !c.checkedInAt && status !== 'missed';

  return (
    <Card data-testid="class-card" data-status={status}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold flex flex-wrap items-center gap-2">
            <CalendarClock size={16} className="text-emerald-400" /> {classTime(c.scheduledAt)}
            <span className="text-zinc-400 font-normal text-sm">· {c.durationMinutes} min</span>
            {c.kind === 'demo' && <Pill>Demo class</Pill>}
          </p>
          <p className="text-sm text-zinc-400 mt-0.5">{c.postTitle}{c.partnerName ? ` · with ${c.partnerName}` : ''}</p>
        </div>
        <span className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${tone.tone}`}>{tone.label}</span>
      </div>

      {live && (
        <div className="mt-4 space-y-3">
          {c.iAmStudent ? (
            canStartNow ? (
              <ActionForm action={startClass}>
                <input type="hidden" name="sessionId" value={c.id} />
                <SubmitButton className={btnPrimary}><KeyRound size={15} /> {c.status === 'in_progress' ? 'Show a new code' : 'Start class & get the code'}</SubmitButton>
                <p className="text-xs text-zinc-500 mt-2">Start when the tutor arrives. You get a 4-digit code; the tutor types it to check in.</p>
              </ActionForm>
            ) : (
              <p className="text-xs text-zinc-500">You can start the class from 30 minutes before it begins.</p>
            )
          ) : c.status === 'in_progress' ? (
            <ActionForm action={checkInClass} resetOnSuccess>
              <input type="hidden" name="sessionId" value={c.id} />
              <Field label="Enter the student's 4-digit code to check in">
                <div className="flex gap-2">
                  <input name="code" inputMode="numeric" pattern="\d{4}" maxLength={4} required placeholder="••••" autoComplete="off" className={`${inputCls} w-32 text-center tracking-[0.4em] text-lg`} />
                  <SubmitButton className={btnPrimary}>Check in</SubmitButton>
                </div>
              </Field>
            </ActionForm>
          ) : (
            <p className="text-xs text-zinc-500">When you arrive, the student starts the class and shows you a 4-digit code.</p>
          )}
          <form action={cancelClass}>
            <input type="hidden" name="sessionId" value={c.id} />
            <input type="hidden" name="back" value={back} />
            <SubmitButton className={btnDanger} confirm="Cancel this class?">Cancel class</SubmitButton>
          </form>
        </div>
      )}

      {c.status === 'in_progress' && c.checkedInAt && (
        <div className="mt-4">
          <p className="text-sm text-emerald-300 flex items-center gap-1.5"><CheckCircle2 size={15} /> Checked in at {classTime(c.checkedInAt)}</p>
          {c.iAmStudent ? (
            <form action={completeClass} className="mt-3">
              <input type="hidden" name="sessionId" value={c.id} />
              <input type="hidden" name="back" value={back} />
              <SubmitButton className={btnPrimary}>The class is finished</SubmitButton>
            </form>
          ) : (
            <p className="text-xs text-zinc-500 mt-2">The student confirms when the class is finished.</p>
          )}
        </div>
      )}
      {c.status === 'completed' && c.completedAt && <p className="mt-3 text-xs text-zinc-500">Finished {classTime(c.completedAt)}</p>}
    </Card>
  );
}

/** A list of classes, plus (when applicationId is given) the form to schedule a new one. */
export default function ClassesPanel({
  classes, back, applicationId,
}: { classes: ClassSession[]; back: string; applicationId?: string }) {
  const now = serverNow();
  return (
    <div className="space-y-3" data-testid="classes-panel">
      {classes.map((c) => <ClassCard key={c.id} c={c} back={back} now={now} />)}

      {applicationId && (
        <Card>
          <h3 className="font-bold mb-1">Schedule a class</h3>
          <p className="text-xs text-zinc-500 mb-4">Times are Bangladesh time. Either of you can schedule; a tutor can&apos;t be booked twice at the same time.</p>
          <ActionForm action={scheduleClass} resetOnSuccess className="space-y-4">
            <input type="hidden" name="applicationId" value={applicationId} />
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Date and time">
                <input name="when" type="datetime-local" required min={nowDhakaInput()} defaultValue={nowDhakaInput(24 * 60).slice(0, 11) + '16:00'} className={inputCls} />
              </Field>
              <Field label="How long">
                <select name="duration" defaultValue="60" className={inputCls}>
                  {[30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m} minutes</option>)}
                </select>
              </Field>
              <Field label="Kind">
                <select name="kind" defaultValue="regular" className={inputCls}>
                  <option value="regular">Regular class</option>
                  <option value="demo">Demo class (first trial)</option>
                </select>
              </Field>
            </div>
            <SubmitButton className={btnGhost}>Schedule</SubmitButton>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
