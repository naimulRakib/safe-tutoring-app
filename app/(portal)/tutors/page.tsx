import Link from 'next/link';
import { getAuthUser } from '@/lib/auth';
import { listAreas, listSubjects, searchTutors } from '@/lib/portal/queries';
import { EmptyState, PageHeader, btnGhost, btnPrimary, inputCls } from '@/app/component/portal/ui';
import TutorCardView from '@/app/component/portal/TutorCardView';

/** Public directory — works signed-out too; filters live in the URL so results are shareable. */
export default async function TutorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) ?? '';
  const num = (v: string) => (/^\d+$/.test(v) ? Number(v) : undefined);

  const viewer = await getAuthUser();
  const [areas, subjects, tutors] = await Promise.all([
    listAreas(),
    listSubjects(),
    searchTutors(viewer?.id ?? null, { areaId: num(one('area')), subjectId: num(one('subject')), verifiedOnly: one('verified') === '1' }),
  ]);

  return (
    <>
      <PageHeader title="Find a tutor" subtitle="Browse tutors by area and subject. To hire one, post a request and let tutors apply." />

      <form className="grid sm:grid-cols-[1fr_1fr_auto_auto] gap-3 mb-8 items-center">
        <select name="area" aria-label="Area" defaultValue={one('area')} className={inputCls}>
          <option value="">All areas</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select name="subject" aria-label="Subject" defaultValue={one('subject')} className={inputCls}>
          <option value="">All subjects</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-zinc-300 whitespace-nowrap">
          <input type="checkbox" name="verified" value="1" defaultChecked={one('verified') === '1'} className="accent-emerald-500" /> Verified only
        </label>
        <div className="flex gap-2">
          <button className={btnPrimary}>Search</button>
          <Link href="/tutors" className={btnGhost}>Reset</Link>
        </div>
      </form>

      {tutors.length === 0 ? (
        <EmptyState title="No tutors found" body="Try a different area or subject, or remove a filter." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {tutors.map((t) => <TutorCardView key={t.tutorId} tutor={t} />)}
        </div>
      )}
    </>
  );
}
