import { requirePage } from '@/lib/portal/session';
import { getMyProfile, listAreas, listSubjects } from '@/lib/portal/queries';
import { createPost } from '@/lib/portal/actions';
import { CLASS_LEVELS, CLASS_LEVEL_LABEL, GENDERS, GENDER_LABEL } from '@/lib/portal/labels';
import { Card, Field, PageHeader, btnPrimary, inputCls } from '@/app/component/portal/ui';
import SubmitButton from '@/app/component/portal/SubmitButton';
import PostLocationField from '@/app/component/portal/PostLocationField';
import ActionForm from '@/app/component/portal/ActionForm';

export default async function NewPostPage() {
  const user = await requirePage('student');
  const [me, areas, subjects] = await Promise.all([getMyProfile(user.id), listAreas(), listSubjects()]);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New tuition request" subtitle="Be specific — tutors apply when it matches what they teach." />
      <ActionForm action={createPost} className="space-y-6">
        <Card className="space-y-4">
          <Field label="Title" hint="For example: Maths and Physics tutor for SSC">
            <input name="title" required minLength={3} maxLength={120} className={inputCls} />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Class">
              <select name="classLevel" required defaultValue={me?.classLevel ?? ''} className={inputCls}>
                <option value="" disabled>Choose class</option>
                {CLASS_LEVELS.map((c) => <option key={c} value={c}>{CLASS_LEVEL_LABEL[c]}</option>)}
              </select>
            </Field>
            <Field label="Area where the tutor will come">
              <select name="areaId" required defaultValue={me?.areaId ?? ''} className={inputCls}>
                <option value="" disabled>Choose area</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          </div>
        </Card>

        <Card>
          <h2 className="font-bold mb-3">Subjects</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {subjects.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm bg-black/30 border border-zinc-800 rounded-lg px-3 py-2 cursor-pointer has-[:checked]:border-emerald-500/60 has-[:checked]:bg-emerald-500/10">
                <input type="checkbox" name="subjectIds" value={s.id} className="accent-emerald-500" />
                {s.name}
              </label>
            ))}
          </div>
        </Card>

        <Card className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Days per week"><input name="daysPerWeek" type="number" min={1} max={7} defaultValue={3} required className={inputCls} /></Field>
            <Field label="Budget from (৳/month)"><input name="budgetMin" type="number" min={0} className={inputCls} /></Field>
            <Field label="Budget up to (৳/month)"><input name="budgetMax" type="number" min={0} className={inputCls} /></Field>
          </div>
          <Field label="Preferred tutor">
            <select name="tutorGender" defaultValue="" className={inputCls}>
              <option value="">No preference</option>
              {GENDERS.map((g) => <option key={g} value={g}>{GENDER_LABEL[g]} tutor</option>)}
            </select>
          </Field>
          <PostLocationField />
          <Field label="Anything else? (optional)" hint="Preferred time, medium, goals. Don't put your phone number or address here — it's public to tutors.">
            <textarea name="details" rows={4} maxLength={2000} className={inputCls} />
          </Field>
        </Card>

        <SubmitButton className={btnPrimary}>Post request</SubmitButton>
      </ActionForm>
    </div>
  );
}
