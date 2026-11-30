'use server';

/**
 * lib/portal/actions.ts — every write the portals can make.
 *
 * Pattern for each action:
 *   1. requireUser()  — identity from the session cookie, never from the form.
 *   2. zod            — validate and normalise the form fields.
 *   3. withUser()     — run as that user, so row-level security and the
 *                       database functions enforce the real rules.
 *   4. redirect       — back to a page, with ?error=… if something failed.
 */
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { AuthError, requireUser } from '@/lib/auth';
import { createClient } from '@/app/utils/supabase/server';
import { withUser, one, friendlyError } from './db';
import { mapPins, type MapPin } from './queries';
import { CLASS_LEVELS, CURRICULUMS, GENDERS } from './labels';
import type { FormState } from './form-state';

// A student can keep this many requests open at once (stops spam; easy to change).
const MAX_OPEN_POSTS = 5;

// ── form helpers ───────────────────────────────────────────────────────────
const text = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const optText = (fd: FormData, k: string) => text(fd, k) || null;
const optInt = (fd: FormData, k: string) => {
  const v = text(fd, k).replace(/[,\s৳]/g, '');
  return v === '' ? null : Number(v);
};
const optFloat = (fd: FormData, k: string) => {
  const v = text(fd, k);
  return v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
};
const ids = (fd: FormData, k: string) =>
  [...new Set(fd.getAll(k).map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))];

const enumOrNull = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (v === '' || v == null ? null : v), z.enum(values).nullable());

/**
 * After any successful write, mark every page as out of date. One change shows
 * up on several screens (a new message on the chat, a count on the request
 * list, the tutor's feed…), and without this the browser's page cache can keep
 * showing the old version after the redirect — which is exactly what happened
 * in production: the message was saved but didn't appear until the next
 * auto-refresh. The app is small, so refreshing everything is the simple choice.
 */
function refreshAfterWrite() {
  revalidatePath('/', 'layout');
}

/**
 * Run `work`, then go to okTo — or back to errTo with the problem in ?error=.
 * okTo = null means "stay on this page": the data is refreshed and no redirect
 * happens. (A redirect to the page you are already on gets stuck in production,
 * so same-page actions must not do it.)
 */
async function finish(okTo: string | null, errTo: string, work: () => Promise<void | string>): Promise<void> {
  let error: string | null = null;
  let dest = okTo;
  try {
    const result = await work();
    if (typeof result === 'string') dest = result;
  } catch (err) {
    if (err instanceof AuthError) redirect('/login');
    error = err instanceof z.ZodError ? (err.issues[0]?.message ?? 'Please check the form.') : friendlyError(err);
  }
  if (error) redirect(`${errTo}${errTo.includes('?') ? '&' : '?'}error=${encodeURIComponent(error)}`);
  refreshAfterWrite();
  if (dest) redirect(dest);
}

/**
 * Same idea as finish(), for forms rendered by <ActionForm>: on a problem it
 * RETURNS the message (the form shows it in place and keeps what was typed)
 * instead of redirecting; on success it redirects — or, with okTo = null,
 * stays on the page and returns an increased `saved` counter (see FormState).
 */
async function formAction(prev: FormState, okTo: string | null, work: () => Promise<void | string>): Promise<FormState> {
  let dest = okTo;
  try {
    const result = await work();
    if (typeof result === 'string') dest = result;
  } catch (err) {
    if (err instanceof AuthError) redirect('/login');
    return { error: err instanceof z.ZodError ? (err.issues[0]?.message ?? 'Please check the form.') : friendlyError(err) };
  }
  refreshAfterWrite();
  if (dest) redirect(dest);
  return { error: null, saved: (prev.saved ?? 0) + 1 };
}

const uuid = z.string().uuid('That item is not valid.');

// ── account ────────────────────────────────────────────────────────────────
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

const phone = z.preprocess(
  (v) => {
    const s = String(v ?? '').replace(/[\s\-()]/g, '');
    return s === '' ? null : s;
  },
  z.string().regex(/^\+?[0-9]{10,15}$/, 'Enter a phone number like 01712345678.').nullable(),
);

const baseProfile = z.object({
  fullName: z.string().trim().min(2, 'Please enter your full name.').max(80, 'That name is too long.'),
  phone,
  gender: enumOrNull(GENDERS),
  areaId: z.number().int().positive('Please choose your area.'),
});

const studentProfile = baseProfile.extend({
  classLevel: enumOrNull(CLASS_LEVELS),
  curriculum: enumOrNull(CURRICULUMS),
  institution: z.string().max(120, 'Institution name is too long.').nullable(),
});

const tutorProfile = baseProfile.extend({
  institution: z.string().max(120, 'Institution name is too long.').nullable(),
  bio: z.string().max(1000, 'Bio can be at most 1000 characters.').nullable(),
  experienceYears: z.number().int().min(0).max(60, 'Experience must be between 0 and 60 years.').nullable(),
  rateMin: z.number().int().min(0, 'Fees cannot be negative.').nullable(),
  rateMax: z.number().int().min(0, 'Fees cannot be negative.').nullable(),
  isAvailable: z.boolean(),
  subjectIds: z.array(z.number().int().positive()),
}).refine((v) => v.rateMin == null || v.rateMax == null || v.rateMin <= v.rateMax, {
  message: 'Minimum fee cannot be higher than the maximum fee.',
  path: ['rateMax'],
});

export async function saveProfile(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, '/home', async () => {
    const user = await requireUser();
    const base = {
      fullName: text(fd, 'fullName'), phone: fd.get('phone'), gender: fd.get('gender'),
      areaId: optInt(fd, 'areaId') ?? 0,
    };

    if (user.role === 'student') {
      const v = studentProfile.parse({
        ...base, classLevel: fd.get('classLevel'), curriculum: fd.get('curriculum'),
        institution: optText(fd, 'institution'),
      });
      await withUser(user.id, async (tx) => {
        await tx.execute(sql`update app.profiles set full_name = ${v.fullName}, phone = ${v.phone},
                             gender = ${v.gender}, area_id = ${v.areaId} where id = ${user.id}`);
        await tx.execute(sql`update app.student_details set class_level = ${v.classLevel},
                             curriculum = ${v.curriculum}, institution = ${v.institution} where profile_id = ${user.id}`);
      }).catch((e) => { throw withPhoneMessage(e); });
    } else {
      const v = tutorProfile.parse({
        ...base, institution: optText(fd, 'institution'), bio: optText(fd, 'bio'),
        experienceYears: optInt(fd, 'experienceYears'), rateMin: optInt(fd, 'rateMin'), rateMax: optInt(fd, 'rateMax'),
        isAvailable: fd.get('isAvailable') === 'on', subjectIds: ids(fd, 'subjectIds'),
      });
      await withUser(user.id, async (tx) => {
        await tx.execute(sql`update app.profiles set full_name = ${v.fullName}, phone = ${v.phone},
                             gender = ${v.gender}, area_id = ${v.areaId} where id = ${user.id}`);
        await tx.execute(sql`update app.tutor_details set institution = ${v.institution}, bio = ${v.bio},
                             experience_years = ${v.experienceYears}, rate_min = ${v.rateMin}, rate_max = ${v.rateMax},
                             is_available = ${v.isAvailable} where profile_id = ${user.id}`);
        await tx.execute(sql`delete from app.tutor_subjects where tutor_id = ${user.id}`);
        for (const subjectId of v.subjectIds) {
          await tx.execute(sql`insert into app.tutor_subjects (tutor_id, subject_id) values (${user.id}, ${subjectId})`);
        }
      }).catch((e) => { throw withPhoneMessage(e); });
    }
  });
}

/** A unique-violation on profiles means the phone number belongs to someone else. */
function withPhoneMessage(err: unknown): Error {
  const code = (err as { cause?: { code?: string } })?.cause?.code;
  return code === '23505' ? new Error('That phone number is already used by another account.') : (err as Error);
}

// ── student: requests ──────────────────────────────────────────────────────
const postSchema = z.object({
  title: z.string().trim().min(3, 'Give your request a short title (at least 3 letters).').max(120, 'Title is too long.'),
  areaId: z.number().int().positive('Please choose the area.'),
  classLevel: z.enum(CLASS_LEVELS, { message: 'Please choose the class.' }),
  daysPerWeek: z.number().int().min(1, 'Days per week must be 1–7.').max(7, 'Days per week must be 1–7.'),
  budgetMin: z.number().int().min(0, 'Budget cannot be negative.').nullable(),
  budgetMax: z.number().int().min(0, 'Budget cannot be negative.').nullable(),
  tutorGender: enumOrNull(GENDERS),
  details: z.string().max(2000, 'Details can be at most 2000 characters.').nullable(),
  subjectIds: z.array(z.number().int().positive()).min(1, 'Choose at least one subject.'),
  // Optional exact tutoring place. Left empty, tutors only ever see the area.
  lat: z.number().min(20.5).max(26.7).nullable(),
  lng: z.number().min(88).max(92.7).nullable(),
}).refine((v) => v.budgetMin == null || v.budgetMax == null || v.budgetMin <= v.budgetMax, {
  message: 'Minimum budget cannot be higher than the maximum.', path: ['budgetMax'],
});

export async function createPost(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, '/student', async () => {
    const user = await requireUser({ role: 'student' });
    const v = postSchema.parse({
      title: text(fd, 'title'), areaId: optInt(fd, 'areaId') ?? 0, classLevel: fd.get('classLevel'),
      daysPerWeek: optInt(fd, 'daysPerWeek') ?? 0, budgetMin: optInt(fd, 'budgetMin'), budgetMax: optInt(fd, 'budgetMax'),
      tutorGender: fd.get('tutorGender'), details: optText(fd, 'details'), subjectIds: ids(fd, 'subjectIds'),
      lat: optFloat(fd, 'lat'), lng: optFloat(fd, 'lng'),
    });

    const postId = await withUser(user.id, async (tx) => {
      const open = await one<{ n: number }>(tx, sql`
        select count(*)::int as n from app.tuition_posts where student_id = ${user.id} and status = 'open'`);
      if ((open?.n ?? 0) >= MAX_OPEN_POSTS) {
        throw new z.ZodError([{ code: 'custom', path: [], message: `You can have up to ${MAX_OPEN_POSTS} open requests. Close one first.` }]);
      }
      const created = await one<{ id: string }>(tx, sql`
        insert into app.tuition_posts (student_id, title, area_id, class_level, days_per_week, budget_min, budget_max, tutor_gender, details)
        values (${user.id}, ${v.title}, ${v.areaId}, ${v.classLevel}, ${v.daysPerWeek}, ${v.budgetMin}, ${v.budgetMax}, ${v.tutorGender}, ${v.details})
        returning id`);
      for (const subjectId of v.subjectIds) {
        await tx.execute(sql`insert into app.post_subjects (post_id, subject_id) values (${created!.id}, ${subjectId})`);
      }
      if (v.lat != null && v.lng != null) {
        await tx.execute(sql`select app.set_post_location(${created!.id}::uuid, ${v.lat}::double precision, ${v.lng}::double precision)`);
      }
      return created!.id;
    });
    return `/student/posts/${postId}`;
  });
}

export async function closePost(fd: FormData) {
  const postId = text(fd, 'postId');
  return finish(null, `/student/posts/${postId}`, async () => {
    const user = await requireUser({ role: 'student' });
    const id = uuid.parse(postId);
    await withUser(user.id, (tx) => tx.execute(sql`select app.close_post(${id})`));
  });
}

// ── applications ───────────────────────────────────────────────────────────
export async function applyToPost(prev: FormState, fd: FormData): Promise<FormState> {
  const postId = text(fd, 'postId');
  return formAction(prev, '/tutor/applications', async () => {
    const user = await requireUser({ role: 'tutor' });
    const id = uuid.parse(postId);
    const message = z.string().max(1000, 'Message can be at most 1000 characters.').parse(text(fd, 'message'));

    const applicationId = await withUser(user.id, async (tx) => {
      const me = await one<{ fullName: string | null }>(tx, sql`select full_name as "fullName" from app.profiles where id = ${user.id}`);
      if (!me?.fullName) throw new z.ZodError([{ code: 'custom', path: [], message: 'Please complete your profile before applying.' }]);
      const row = await one<{ id: string }>(tx, sql`
        insert into app.applications (post_id, tutor_id, message) values (${id}, ${user.id}, ${message || null}) returning id`);
      return row!.id;
    });
    return `/chat/${applicationId}`;
  });
}

/** Only ever redirect to a path on this site (blocks open-redirects via a forged form field). */
function safeBack(fd: FormData, fallback: string): string {
  const back = String(fd.get('back') ?? '');
  return /^\/[A-Za-z0-9/_\-?=&.%]*$/.test(back) && !back.startsWith('//') ? back : fallback;
}

async function applicationAction(fd: FormData, okTo: ((id: string) => string) | null, call: (id: string) => ReturnType<typeof sql>) {
  const raw = text(fd, 'applicationId');
  return finish(okTo ? okTo(raw) : null, safeBack(fd, '/home'), async () => {
    const user = await requireUser();
    const id = uuid.parse(raw);
    await withUser(user.id, (tx) => tx.execute(call(id)));
  });
}

export async function acceptApplication(fd: FormData) {
  return applicationAction(fd, (id) => `/chat/${id}`, (id) => sql`select app.accept_application(${id})`);
}
export async function rejectApplication(fd: FormData) {
  return applicationAction(fd, null, (id) => sql`select app.reject_application(${id})`);
}
export async function withdrawApplication(fd: FormData) {
  return applicationAction(fd, null, (id) => sql`select app.withdraw_application(${id})`);
}

// ── chat and reviews ───────────────────────────────────────────────────────
export async function sendMessage(prev: FormState, fd: FormData): Promise<FormState> {
  const raw = text(fd, 'applicationId');
  return formAction(prev, null, async () => {
    const user = await requireUser();
    const id = uuid.parse(raw);
    const body = z.string().trim().min(1, 'Type a message first.').max(2000, 'Message is too long (2000 characters max).').parse(text(fd, 'body'));
    await withUser(user.id, (tx) => tx.execute(sql`
      insert into app.messages (application_id, sender_id, body) values (${id}, ${user.id}, ${body})`));
  });
}

export async function submitReview(prev: FormState, fd: FormData): Promise<FormState> {
  const raw = text(fd, 'applicationId');
  return formAction(prev, null, async () => {
    const user = await requireUser({ role: 'student' });
    const id = uuid.parse(raw);
    const rating = z.number().int().min(1, 'Please choose a rating from 1 to 5.').max(5, 'Please choose a rating from 1 to 5.')
      .parse(optInt(fd, 'rating') ?? 0);
    const comment = z.string().max(1000, 'Comment can be at most 1000 characters.').parse(text(fd, 'comment'));
    await withUser(user.id, (tx) => tx.execute(sql`
      insert into app.reviews (application_id, rating, comment) values (${id}, ${rating}, ${comment || null})`));
  });
}

// ── map and location ───────────────────────────────────────────────────────
const point = z.object({
  lat: z.number().min(20.5, 'That location is outside Bangladesh.').max(26.7, 'That location is outside Bangladesh.'),
  lng: z.number().min(88, 'That location is outside Bangladesh.').max(92.7, 'That location is outside Bangladesh.'),
});

export type LocationResult = { ok: true } | { ok: false; error: string };

/** The user chose "Share my location on the map". Only ever saves the caller's OWN location. */
export async function shareMyLocation(lat: number, lng: number): Promise<LocationResult> {
  try {
    const user = await requireUser();
    const p = point.parse({ lat, lng });
    await withUser(user.id, (tx) => tx.execute(sql`select app.set_my_location(${p.lat}::double precision, ${p.lng}::double precision)`));
    refreshAfterWrite();
    return { ok: true };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: 'Please sign in first.' };
    return { ok: false, error: err instanceof z.ZodError ? (err.issues[0]?.message ?? 'That location is not valid.') : friendlyError(err) };
  }
}

/** Stop sharing: the stored coordinates are deleted, not just hidden. */
export async function hideMyLocation(): Promise<LocationResult> {
  try {
    const user = await requireUser();
    await withUser(user.id, (tx) => tx.execute(sql`select app.hide_my_location()`));
    refreshAfterWrite();
    return { ok: true };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: 'Please sign in first.' };
    return { ok: false, error: friendlyError(err) };
  }
}

const mapFilters = z.object({
  lat: z.number().min(20.5).max(26.7).nullable().optional(),
  lng: z.number().min(88).max(92.7).nullable().optional(),
  radiusKm: z.number().min(0.5).max(200).nullable().optional(),
  subjectId: z.number().int().positive().nullable().optional(),
});

/** Re-fetch the map for new filters or a new centre (read-only). */
export async function fetchMapPins(filters: z.input<typeof mapFilters>): Promise<{ pins: MapPin[] } | { error: string }> {
  try {
    const user = await requireUser();
    const f = mapFilters.parse(filters);
    return { pins: await mapPins(user.id, f) };
  } catch (err) {
    if (err instanceof AuthError) return { error: 'Please sign in first.' };
    return { error: err instanceof z.ZodError ? 'Those map filters are not valid.' : friendlyError(err) };
  }
}

// ── two-way contact ────────────────────────────────────────────────────────
/** A student invites a tutor to one of their open requests, with a first message; opens the chat. */
export async function inviteTutor(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, '/student', async () => {
    const user = await requireUser({ role: 'student' });
    const postId = uuid.parse(text(fd, 'postId'));
    const tutorId = uuid.parse(text(fd, 'tutorId'));
    const message = z.string().trim().min(1, 'Please write a short message to the tutor.').max(1000, 'Message can be at most 1000 characters.')
      .parse(text(fd, 'message'));
    const row = await withUser(user.id, (tx) => one<{ id: string }>(tx, sql`
      select app.invite_tutor(${postId}::uuid, ${tutorId}::uuid, ${message}) as id`));
    return `/chat/${row!.id}`;
  });
}
