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
import { AuthError, SuspendedError, requireUser } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { createClient } from '@/app/utils/supabase/server';
import { withUser, one, friendlyError } from './db';
import { alertTrail, mapPins, sosFeed, unreadCount, type MapPin, type SosAlert } from './queries';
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
    if (err instanceof AuthError) redirect(err instanceof SuspendedError ? '/suspended' : '/login');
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
async function formAction(prev: FormState, okTo: string | null, work: () => Promise<void | string | { info: string }>): Promise<FormState> {
  let dest = okTo;
  let info: string | undefined;
  try {
    const result = await work();
    if (typeof result === 'string') dest = result;
    else if (result) info = result.info;
  } catch (err) {
    if (err instanceof AuthError) redirect(err instanceof SuspendedError ? '/suspended' : '/login');
    return { error: err instanceof z.ZodError ? (err.issues[0]?.message ?? 'Please check the form.') : friendlyError(err) };
  }
  refreshAfterWrite();
  if (dest) redirect(dest);
  return { error: null, saved: (prev.saved ?? 0) + 1, info };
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

// ── tutor verification ─────────────────────────────────────────────────────
/** Throw a message that is safe to show to the user as-is. */
const userError = (message: string) => new z.ZodError([{ code: 'custom', path: [], message }]);

const DOCUMENT_TYPES: Record<string, { ext: string; magic: (b: Uint8Array) => boolean }> = {
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  'image/webp': { ext: 'webp', magic: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 },
  'application/pdf': { ext: 'pdf', magic: (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 },
};
const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024; // the storage bucket enforces the same limit

/**
 * A tutor uploads a student ID or certificate. The file goes into the PRIVATE
 * "verification" bucket under their own user-id folder (storage rules let only
 * them and admins read it), then a pending request is recorded.
 */
export async function submitVerification(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, null, async () => {
    const user = await requireUser({ role: 'tutor' });
    const kind = z.enum(['student_id', 'certificate'], { message: 'Choose what you are uploading.' }).parse(fd.get('kind'));

    const file = fd.get('document');
    if (!(file instanceof File) || file.size === 0) throw userError('Please choose a file to upload.');
    if (file.size > MAX_DOCUMENT_BYTES) throw userError('That file is too big. Please upload one under 4 MB (a phone photo of the document is usually fine).');
    const type = DOCUMENT_TYPES[file.type];
    if (!type) throw userError('Please upload a photo (JPG, PNG, WebP) or a PDF.');

    // Check the real contents, not just the name or the type the browser claims.
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (!type.magic(head)) throw userError('That file does not look like a real ' + (type.ext === 'pdf' ? 'PDF' : 'photo') + '. Please try another.');

    const path = `${user.id}/${crypto.randomUUID()}.${type.ext}`;
    const supabase = await createClient(); // the user's own session: storage rules apply to them
    const { error: uploadError } = await supabase.storage.from('verification').upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) throw userError('The upload did not work. Please try again.');

    try {
      await withUser(user.id, (tx) => tx.execute(sql`
        insert into app.verification_requests (tutor_id, kind, document_path) values (${user.id}, ${kind}, ${path})`));
    } catch (err) {
      await supabase.storage.from('verification').remove([path]); // don't leave an orphaned file behind
      const code = (err as { cause?: { code?: string } })?.cause?.code;
      if (code === '23505') throw userError('You already have a request waiting for review.');
      throw err;
    }
  });
}

/** Admin: approve or reject a waiting request (the database re-checks the caller is an admin). */
export async function reviewVerification(fd: FormData) {
  return finish(null, '/admin?tab=verification', async () => {
    const admin = await requireUser();
    const id = uuid.parse(text(fd, 'requestId'));
    const approve = text(fd, 'decision') === 'approve';
    const note = z.string().max(500, 'The note can be at most 500 characters.').parse(text(fd, 'note'));
    if (!approve && !note) throw userError('Please write a short reason so the tutor knows what to fix.');
    await withUser(admin.id, (tx) => tx.execute(sql`select app.review_verification(${id}::uuid, ${approve}, ${note || null})`));
  });
}

// ── classes and attendance ─────────────────────────────────────────────────
// The app is for Dhaka, so the time a person types is Bangladesh time (UTC+6, no daylight saving).
const dhakaTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Please choose the date and time of the class.');

export async function scheduleClass(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, null, async () => {
    const user = await requireUser();
    const applicationId = uuid.parse(text(fd, 'applicationId'));
    const when = dhakaTime.parse(text(fd, 'when'));
    const duration = z.coerce.number().int().min(30, 'A class lasts at least 30 minutes.').max(240, 'A class lasts at most 4 hours.').parse(text(fd, 'duration'));
    const kind = z.enum(['demo', 'regular']).parse(text(fd, 'kind') || 'regular');
    const at = `${when}:00+06:00`;
    await withUser(user.id, (tx) => tx.execute(sql`
      select app.schedule_class(${applicationId}::uuid, ${at}::timestamptz, ${duration}::int, ${kind}::app.session_kind)`));
  });
}

/** The student starts the class and is shown the code ONCE (only a hash is stored). */
export async function startClass(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, null, async () => {
    const user = await requireUser();
    const id = uuid.parse(text(fd, 'sessionId'));
    const row = await withUser(user.id, (tx) => one<{ code: string }>(tx, sql`select app.start_class(${id}::uuid) as code`));
    return { info: `Show this code to the tutor when they arrive: ${row!.code}` };
  });
}

/** The tutor enters the student's code. A wrong code is counted by the database (5 tries). */
export async function checkInClass(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, null, async () => {
    const user = await requireUser();
    const id = uuid.parse(text(fd, 'sessionId'));
    const code = z.string().regex(/^\d{4}$/, 'The code has 4 digits.').parse(text(fd, 'code'));
    const result = await withUser(user.id, (tx) => one<{ r: { ok: boolean; attempts_left?: number } }>(tx, sql`
      select app.check_in(${id}::uuid, ${code}) as r`));
    // Thrown AFTER the transaction finished, so the database keeps the count of wrong guesses.
    if (!result!.r.ok) {
      const left = result!.r.attempts_left ?? 0;
      throw userError(left > 0 ? `That code is not right. You have ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That was the last try. Ask the student to show a new code.');
    }
    return { info: "You're checked in. Have a good class!" };
  });
}

async function classButton(fd: FormData, call: (id: string) => ReturnType<typeof sql>) {
  const raw = text(fd, 'sessionId');
  return finish(null, safeBack(fd, '/classes'), async () => {
    const user = await requireUser();
    const id = uuid.parse(raw);
    await withUser(user.id, (tx) => tx.execute(call(id)));
  });
}
export async function completeClass(fd: FormData) { return classButton(fd, (id) => sql`select app.complete_class(${id}::uuid)`); }
export async function cancelClass(fd: FormData) { return classButton(fd, (id) => sql`select app.cancel_class(${id}::uuid)`); }

// ── agreements ─────────────────────────────────────────────────────────────
const agreementForm = z.object({
  applicationId: uuid,
  fee: z.coerce.number({ error: 'Please enter the monthly fee.' }).int('The fee is a whole number of taka.')
    .min(500, 'The monthly fee must be at least Tk 500.').max(200000, 'The monthly fee can be at most Tk 200,000.'),
  days: z.array(z.coerce.number().int().min(0).max(6)).min(1, 'Please choose at least one day of the week.'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Please choose the class time.'),
  duration: z.coerce.number().int().min(30, 'A class lasts at least 30 minutes.').max(240, 'A class lasts at most 4 hours.'),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please choose the start date.'),
  notes: z.string().max(500, 'Notes can be at most 500 characters.').nullable(),
});

/** Propose terms, or send different terms in reply (that replaces the proposal waiting). */
export async function proposeAgreement(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, null, async () => {
    const user = await requireUser();
    const f = agreementForm.parse({
      applicationId: text(fd, 'applicationId'), fee: text(fd, 'fee'), days: fd.getAll('days').map(String),
      time: text(fd, 'time'), duration: text(fd, 'duration'), start: text(fd, 'start'), notes: optText(fd, 'notes'),
    });
    await withUser(user.id, (tx) => tx.execute(sql`
      select app.propose_agreement(${f.applicationId}::uuid, ${f.fee}::int, ${`{${f.days.join(',')}}`}::int[],
                                   ${f.time}::time, ${f.duration}::int, ${f.start}::date, ${f.notes})`));
  });
}

async function agreementButton(fd: FormData, call: (id: string) => ReturnType<typeof sql>) {
  const raw = text(fd, 'agreementId');
  return finish(null, safeBack(fd, '/classes'), async () => {
    const user = await requireUser();
    const id = uuid.parse(raw);
    await withUser(user.id, (tx) => tx.execute(call(id)));
  });
}
export async function acceptAgreement(fd: FormData) { return agreementButton(fd, (id) => sql`select app.respond_agreement(${id}::uuid, true)`); }
export async function declineAgreement(fd: FormData) { return agreementButton(fd, (id) => sql`select app.respond_agreement(${id}::uuid, false)`); }
export async function endAgreement(fd: FormData) {
  const reason = optText(fd, 'reason');
  return agreementButton(fd, (id) => sql`select app.end_agreement(${id}::uuid, ${reason})`);
}

// ── monthly fees ───────────────────────────────────────────────────────────
const feeForm = z.object({
  agreementId: uuid,
  month: z.string().regex(/^\d{4}-\d{2}-01$/, 'That month is not valid.'),
  amount: z.coerce.number({ error: 'Please enter the amount.' }).int('Whole taka only.').min(1, 'Please enter the amount.').max(500000, 'That amount is too large.'),
  method: z.enum(['cash', 'bkash', 'nagad', 'rocket', 'bank', 'other'], { error: 'Please choose how it was paid.' }),
});

/** Student: "I paid this month". Tutor: "I received it". */
export async function recordFeePayment(fd: FormData) {
  return finish(null, safeBack(fd, '/classes'), async () => {
    const user = await requireUser();
    const f = feeForm.parse({ agreementId: text(fd, 'agreementId'), month: text(fd, 'month'), amount: text(fd, 'amount'), method: text(fd, 'method') });
    await withUser(user.id, (tx) => tx.execute(sql`
      select app.record_fee_payment(${f.agreementId}::uuid, ${f.month}::date, ${f.amount}::int, ${f.method}::app.payment_method, null)`));
  });
}

/** Tutor answers a payment the student marked. */
export async function answerFeePayment(fd: FormData) {
  return finish(null, safeBack(fd, '/classes'), async () => {
    const user = await requireUser();
    const id = uuid.parse(text(fd, 'paymentId'));
    const received = text(fd, 'received') === 'yes';
    await withUser(user.id, (tx) => tx.execute(sql`select app.confirm_fee_payment(${id}::uuid, ${received})`));
  });
}

// ── trust & safety ─────────────────────────────────────────────────────────
export async function blockUser(fd: FormData) {
  const raw = text(fd, 'userId');
  return finish(null, safeBack(fd, '/profile'), async () => {
    const user = await requireUser();
    await withUser(user.id, (tx) => tx.execute(sql`select app.block_user(${uuid.parse(raw)}::uuid)`));
  });
}

export async function unblockUser(fd: FormData) {
  const raw = text(fd, 'userId');
  return finish(null, safeBack(fd, '/profile'), async () => {
    const user = await requireUser();
    await withUser(user.id, (tx) => tx.execute(sql`select app.unblock_user(${uuid.parse(raw)}::uuid)`));
  });
}

const REPORT_REASONS = ['harassment', 'fake_profile', 'scam', 'inappropriate', 'no_show', 'other'] as const;

export async function reportUser(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, null, async () => {
    const user = await requireUser();
    const who = uuid.parse(text(fd, 'userId'));
    const reason = z.enum(REPORT_REASONS, { error: 'Please choose a reason.' }).parse(text(fd, 'reason'));
    const details = z.string().max(1000, 'Please keep the details under 1000 characters.').parse(text(fd, 'details'));
    const app = text(fd, 'applicationId') ? uuid.parse(text(fd, 'applicationId')) : null;
    await withUser(user.id, (tx) => tx.execute(sql`
      select app.report_user(${who}::uuid, ${reason}::app.report_reason, ${details || null}, ${app}::uuid)`));
    return { info: 'Thank you. An admin will look at your report. You can also block this person.' };
  });
}

/**
 * Delete my account: the database wipes the personal data and ends what is
 * going on; then the login is retired (email freed, password scrambled, banned)
 * and uploaded documents are removed. If retiring the login fails, the account
 * still cannot be used: a deleted profile is never signed in again (lib/auth.ts).
 */
export async function deleteMyAccount(prev: FormState, fd: FormData): Promise<FormState> {
  let userId = '';
  const result = await formAction(prev, null, async () => {
    const user = await requireUser({ allowSuspended: true });
    if (text(fd, 'confirm') !== 'DELETE') throw userError('Type DELETE (in capital letters) to confirm.');
    await withUser(user.id, (tx) => tx.execute(sql`select app.delete_my_account()`));
    userId = user.id;
  });
  if (!userId) return result;

  try {
    const admin = supabaseAdmin();
    const { data: files } = await admin.storage.from('verification').list(userId, { limit: 100 });
    if (files?.length) await admin.storage.from('verification').remove(files.map((f) => `${userId}/${f.name}`));
    const { error } = await admin.auth.admin.updateUserById(userId, {
      email: `deleted-${userId}@deleted.invalid`,
      password: crypto.randomUUID() + crypto.randomUUID(),
      ban_duration: '876000h',
      user_metadata: {},
    });
    if (error) throw error;
  } catch (err) {
    console.error('[delete account] could not retire the login', userId, (err as Error).message);
  }
  await (await createClient()).auth.signOut();
  redirect('/goodbye');
}

// ── admin: moderation ──────────────────────────────────────────────────────
export async function resolveReport(fd: FormData) {
  return finish(null, '/admin', async () => {
    const admin = await requireUser();
    const id = uuid.parse(text(fd, 'reportId'));
    const dismiss = text(fd, 'decision') === 'dismiss';
    const suspend = text(fd, 'decision') === 'suspend';
    const note = z.string().max(300, 'Keep the note under 300 characters.').parse(text(fd, 'note'));
    if (suspend && !note) throw userError('Write the reason for the suspension (the person will see it).');
    await withUser(admin.id, async (tx) => {
      if (suspend) await tx.execute(sql`select app.admin_set_suspended(${uuid.parse(text(fd, 'userId'))}::uuid, true, ${note})`);
      await tx.execute(sql`select app.resolve_report(${id}::uuid, ${dismiss}, ${note || null})`);
    });
  });
}

export async function setSuspended(fd: FormData) {
  return finish(null, '/admin', async () => {
    const admin = await requireUser();
    const who = uuid.parse(text(fd, 'userId'));
    const suspend = text(fd, 'suspend') === 'yes';
    await withUser(admin.id, (tx) => tx.execute(sql`select app.admin_set_suspended(${who}::uuid, ${suspend}, ${optText(fd, 'reason')})`));
  });
}

export async function setReviewHidden(fd: FormData) {
  return finish(null, '/admin', async () => {
    const admin = await requireUser();
    const id = uuid.parse(text(fd, 'reviewId'));
    await withUser(admin.id, (tx) => tx.execute(sql`select app.admin_set_review_hidden(${id}::uuid, ${text(fd, 'hidden') === 'yes'})`));
  });
}

// ── SOS ────────────────────────────────────────────────────────────────────
export type SosResult = { ok: true; alertId: string } | { ok: false; error: string };
const sosError = (err: unknown): SosResult => ({
  ok: false,
  error: err instanceof AuthError ? 'Please sign in first.' : err instanceof z.ZodError ? (err.issues[0]?.message ?? 'That is not valid.') : friendlyError(err),
});

export async function startSos(lat: number, lng: number, sessionId: string | null): Promise<SosResult> {
  try {
    const user = await requireUser();
    const p = point.parse({ lat, lng });
    const session = sessionId ? uuid.parse(sessionId) : null;
    const row = await withUser(user.id, (tx) => one<{ id: string }>(tx, sql`
      select app.start_sos(${p.lat}::double precision, ${p.lng}::double precision, ${session}::uuid) as id`));
    return { ok: true, alertId: row!.id };
  } catch (err) { return sosError(err); }
}

export async function pingSos(alertId: string, lat: number, lng: number): Promise<SosResult> {
  try {
    const user = await requireUser();
    const id = uuid.parse(alertId);
    const p = point.parse({ lat, lng });
    await withUser(user.id, (tx) => tx.execute(sql`select app.add_sos_ping(${id}::uuid, ${p.lat}::double precision, ${p.lng}::double precision)`));
    return { ok: true, alertId: id };
  } catch (err) { return sosError(err); }
}

/** "I'm safe": the person closes their own alert. */
export async function stopSos(alertId: string): Promise<SosResult> {
  try {
    const user = await requireUser();
    const id = uuid.parse(alertId);
    await withUser(user.id, (tx) => tx.execute(sql`select app.resolve_sos(${id}::uuid, ${'Closed by the person'})`));
    refreshAfterWrite();
    return { ok: true, alertId: id };
  } catch (err) { return sosError(err); }
}

export async function setEmergencyContact(prev: FormState, fd: FormData): Promise<FormState> {
  return formAction(prev, null, async () => {
    const user = await requireUser();
    const name = z.string().trim().min(2, 'Please enter their name.').max(80, 'That name is too long.').parse(text(fd, 'contactName'));
    const phone = z.string().trim().min(10, 'Enter a phone number like 01712345678.').parse(text(fd, 'contactPhone'));
    await withUser(user.id, (tx) => tx.execute(sql`select app.set_emergency_contact(${name}, ${phone})`));
    return { info: 'Emergency contact saved.' };
  });
}

/** Admin: the live SOS list (the database re-checks the caller is an admin). */
/** For the bell's quiet background check (every 30 s while the tab is visible). */
export async function fetchUnreadCount(): Promise<number> {
  try {
    const user = await requireUser();
    return await unreadCount(user.id);
  } catch {
    return -1;   // unknown: the bell keeps what it shows
  }
}

export async function fetchSosFeed(): Promise<{ feed: SosAlert[] } | { error: string }> {
  try {
    const user = await requireUser();
    return { feed: await sosFeed(user.id) };
  } catch (err) {
    return { error: err instanceof AuthError ? 'Please sign in first.' : friendlyError(err) };
  }
}

export async function fetchAlertTrail(alertId: string): Promise<{ trail: Array<{ lat: number; lng: number; at: string }> } | { error: string }> {
  try {
    const user = await requireUser();
    return { trail: await alertTrail(user.id, uuid.parse(alertId)) };
  } catch (err) {
    return { error: err instanceof AuthError ? 'Please sign in first.' : friendlyError(err) };
  }
}

/** Admin closes an alert after contacting the person. */
export async function resolveSosByAdmin(fd: FormData) {
  return finish(null, '/admin', async () => {
    const admin = await requireUser();
    const id = uuid.parse(text(fd, 'alertId'));
    const note = z.string().max(500, 'The note can be at most 500 characters.').parse(text(fd, 'note'));
    await withUser(admin.id, (tx) => tx.execute(sql`select app.resolve_sos(${id}::uuid, ${note || null})`));
  });
}
