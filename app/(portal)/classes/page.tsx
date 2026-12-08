import Link from 'next/link';
import { requirePage } from '@/lib/portal/session';
import { myClasses } from '@/lib/portal/queries';
import { Notice, PageHeader, EmptyState } from '@/app/component/portal/ui';
import { serverNow } from '@/lib/portal/time';
import ClassesPanel from '@/app/component/portal/ClassesPanel';

/** All my classes, upcoming first. Scheduling happens inside each conversation. */
export default async function ClassesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePage();
  const sp = await searchParams;
  const all = await myClasses(user.id);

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
