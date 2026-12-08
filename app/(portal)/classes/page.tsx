import Link from 'next/link';
import { requirePage } from '@/lib/portal/session';
import { myClassesAndAgreements } from '@/lib/portal/queries';
import { Notice, PageHeader, EmptyState } from '@/app/component/portal/ui';
import { serverNow } from '@/lib/portal/time';
import ClassesPanel from '@/app/component/portal/ClassesPanel';

/** All my classes, upcoming first. Scheduling happens inside each conversation. */
export default async function ClassesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePage();
  const sp = await searchParams;
  const { classes: all, agreements } = await myClassesAndAgreements(user.id);
  const tuitions = agreements.filter((g) => g.status === 'active' || g.status === 'proposed');

  const now = serverNow();
  const upcoming = all.filter((c) => (c.status === 'scheduled' || c.status === 'in_progress') && new Date(c.endsAt).getTime() + 3600_000 >= now);
  const past = all.filter((c) => !upcoming.includes(c)).reverse();
  const held = all.filter((c) => c.status === 'completed').length;

  return (
    <>
      <PageHeader
        title="My classes"
        subtitle={`${held} class${held === 1 ? '' : 'es'} held so far. To schedule a class, open the conversation with ${user.role === 'student' ? 'your tutor' : 'your student'}.`}
      />
      <Notice error={sp.error} />

      {tuitions.length > 0 && (
        <section className="mb-8" data-testid="tuitions">
          <h2 className="font-bold mb-3">Your tuitions</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {tuitions.map((g) => (
              <Link key={g.id} href={`/chat/${g.applicationId}`} className="block rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 hover:border-zinc-600 min-w-0">
                <p className="font-semibold break-words">{g.partnerName ?? (g.iAmStudent ? 'Tutor' : 'Student')}</p>
                <p className="text-xs text-zinc-400 break-words">{g.postTitle}</p>
                <p className="text-sm mt-2">
                  Tk {g.monthlyFee.toLocaleString('en-IN')}/month ·{' '}
                  {g.status === 'active'
                    ? <span className="text-emerald-300">{g.heldThisMonth} of {g.plannedThisMonth} classes held this month</span>
                    : <span className="text-amber-300">{g.proposedByMe ? 'waiting for them to accept' : 'waiting for your answer'}</span>}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {all.length === 0 ? (
        <EmptyState title="No classes yet" body="Once a tutor has been accepted, either of you can schedule a class from your conversation." href={user.role === 'student' ? '/student' : '/tutor/applications'} cta={user.role === 'student' ? 'My requests' : 'My applications'} />
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="font-bold mb-3">Upcoming ({upcoming.length})</h2>
            {upcoming.length ? <ClassesPanel classes={upcoming} back="/classes" /> : <p className="text-sm text-zinc-500">Nothing scheduled.</p>}
          </section>
          {past.length > 0 && (
            <section>
              <h2 className="font-bold mb-3">Earlier ({past.length})</h2>
              <ClassesPanel classes={past} back="/classes" />
            </section>
          )}
          <p className="text-xs text-zinc-500">Open a conversation from <Link href={user.role === 'student' ? '/student' : '/tutor/applications'} className="underline">here</Link> to schedule more.</p>
        </div>
      )}
    </>
  );
}
