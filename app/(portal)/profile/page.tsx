import { BadgeCheck } from 'lucide-react';
import { requirePage } from '@/lib/portal/session';
import { getMyProfile, listAreas, listSubjects, myBlocks, myEmergencyContact, myVerification } from '@/lib/portal/queries';
import { saveProfile } from '@/lib/portal/actions';
import { CLASS_LEVELS, CLASS_LEVEL_LABEL, CURRICULUMS, CURRICULUM_LABEL, GENDERS, GENDER_LABEL } from '@/lib/portal/labels';
import { Card, Field, PageHeader, btnPrimary, inputCls } from '@/app/component/portal/ui';
import SubmitButton from '@/app/component/portal/SubmitButton';
import LocationCard from '@/app/component/portal/LocationCard';
import VerificationCard from '@/app/component/portal/VerificationCard';
import EmergencyContactCard from '@/app/component/portal/EmergencyContactCard';
import ActionForm from '@/app/component/portal/ActionForm';
import { BlockedCard, DeleteAccountCard } from '@/app/component/portal/AccountCards';

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePage();
  const sp = await searchParams;
  const [me, areas, subjects, verification, contact, blocked] = await Promise.all([
    getMyProfile(user.id), listAreas(), listSubjects(),
    user.role === 'tutor' ? myVerification(user.id) : Promise.resolve(null),
    myEmergencyContact(user.id), myBlocks(user.id),
  ]);
  if (!me) return null;

  const isTutor = me.role === 'tutor';
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={sp.welcome ? 'Welcome! Finish your profile' : 'Your profile'}
        subtitle={isTutor
          ? 'Students find you by area and subject. A complete profile gets more requests.'
          : 'Tutors see this only after you accept them. Your phone number stays private until then.'}
      />

      <ActionForm action={saveProfile} className="space-y-6">
        <Card className="space-y-4">
          <Field label="Full name"><input name="fullName" defaultValue={me.fullName ?? ''} required minLength={2} maxLength={80} className={inputCls} /></Field>
          <Field label="Phone" hint={isTutor ? 'Shared only with a student who accepts you.' : 'Shared only with a tutor you accept.'}>
            <input name="phone" defaultValue={me.phone ?? ''} inputMode="tel" placeholder="01712345678" className={inputCls} />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Area">
              <select name="areaId" defaultValue={me.areaId ?? ''} required className={inputCls}>
                <option value="" disabled>Choose your area</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Gender">
              <select name="gender" defaultValue={me.gender ?? ''} className={inputCls}>
                <option value="">Prefer not to say</option>
                {GENDERS.map((g) => <option key={g} value={g}>{GENDER_LABEL[g]}</option>)}
              </select>
            </Field>
          </div>
        </Card>

        {!isTutor && (
          <Card className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Class">
                <select name="classLevel" defaultValue={me.classLevel ?? ''} className={inputCls}>
                  <option value="">Not set</option>
                  {CLASS_LEVELS.map((c) => <option key={c} value={c}>{CLASS_LEVEL_LABEL[c]}</option>)}
                </select>
              </Field>
              <Field label="Curriculum">
                <select name="curriculum" defaultValue={me.curriculum ?? ''} className={inputCls}>
                  <option value="">Not set</option>
                  {CURRICULUMS.map((c) => <option key={c} value={c}>{CURRICULUM_LABEL[c]}</option>)}
                </select>
              </Field>
            </div>
            <Field label="School / college"><input name="institution" defaultValue={me.studentInstitution ?? ''} maxLength={120} className={inputCls} /></Field>
          </Card>
        )}

        {isTutor && (
          <>
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold">About you</h2>
                {me.isVerified && <span className="flex items-center gap-1 text-emerald-300 text-xs font-bold"><BadgeCheck size={14} /> Verified</span>}
              </div>
              <Field label="University / institution"><input name="institution" defaultValue={me.tutorInstitution ?? ''} maxLength={120} placeholder="e.g. BUET, Dhaka University" className={inputCls} /></Field>
              <Field label="Short bio" hint="What you teach and how you teach it.">
                <textarea name="bio" defaultValue={me.bio ?? ''} maxLength={1000} rows={4} className={inputCls} />
              </Field>
              <div className="grid sm:grid-cols-3 gap-4">
                <Field label="Experience (years)"><input name="experienceYears" type="number" min={0} max={60} defaultValue={me.experienceYears ?? ''} className={inputCls} /></Field>
                <Field label="Fee from (৳/month)"><input name="rateMin" type="number" min={0} defaultValue={me.rateMin ?? ''} className={inputCls} /></Field>
                <Field label="Fee up to (৳/month)"><input name="rateMax" type="number" min={0} defaultValue={me.rateMax ?? ''} className={inputCls} /></Field>
              </div>
              <label className="flex items-center gap-3 text-sm">
                <input type="checkbox" name="isAvailable" defaultChecked={me.isAvailable} className="w-4 h-4 accent-emerald-500" />
                I am taking new students
              </label>
            </Card>

            <Card>
              <h2 className="font-bold mb-1">Subjects you teach</h2>
              <p className="text-xs text-zinc-500 mb-4">You only see requests that need one of these subjects.</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {subjects.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm bg-black/30 border border-zinc-800 rounded-lg px-3 py-2 cursor-pointer has-[:checked]:border-emerald-500/60 has-[:checked]:bg-emerald-500/10">
                    <input type="checkbox" name="subjectIds" value={s.id} defaultChecked={me.subjectIds.includes(s.id)} className="accent-emerald-500" />
                    {s.name}
                  </label>
                ))}
              </div>
            </Card>
          </>
        )}

        <SubmitButton className={btnPrimary}>Save profile</SubmitButton>
      </ActionForm>

      <div className="mt-10 space-y-4">
        <LocationCard role={me.role} sharing={me.showOnMap} since={me.locationUpdatedAt} />
        {isTutor && <VerificationCard verified={me.isVerified} latest={verification} />}
        <EmergencyContactCard contact={contact} />
        <BlockedCard blocked={blocked} />
        <DeleteAccountCard />
      </div>
    </div>
  );
}
