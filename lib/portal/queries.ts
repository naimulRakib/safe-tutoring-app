/**
 * lib/portal/queries.ts — every read the portals need.
 *
 * Each function takes the user id from requireUser()/requirePage() and runs as
 * that user through withUser(), so row-level security decides what comes back.
 * Rows are aliased to camelCase in SQL, so results map straight to the types.
 */
import 'server-only';
import { sql } from 'drizzle-orm';
import { withUser, rows, one, type Tx } from './db';

// ── shared lookups (public reference data) ─────────────────────────────────
export type Option = { id: number; name: string };

export async function listAreas(): Promise<Option[]> {
  return withUser(null, (tx) => rows<Option>(tx, sql`select id, name_en as name from app.areas order by name_en`));
}
export async function listSubjects(): Promise<Option[]> {
  return withUser(null, (tx) => rows<Option>(tx, sql`select id, name_en as name from app.subjects order by name_en`));
}

// ── me ─────────────────────────────────────────────────────────────────────
export type MyProfile = {
  id: string; role: 'student' | 'tutor';
  fullName: string | null; phone: string | null; gender: 'male' | 'female' | null; areaId: number | null;
  // student
  classLevel: string | null; curriculum: string | null; studentInstitution: string | null;
  // tutor
  tutorInstitution: string | null; bio: string | null; experienceYears: number | null;
  rateMin: number | null; rateMax: number | null; isVerified: boolean; isAvailable: boolean;
  subjectIds: number[];
  // Location sharing (the coordinates themselves can never be read back, only whether they are set)
  showOnMap: boolean; locationUpdatedAt: string | null;
};

export async function getMyProfile(userId: string): Promise<MyProfile | null> {
  return withUser(userId, (tx) => one<MyProfile>(tx, sql`
    select p.id, p.role, p.full_name as "fullName", p.phone, p.gender, p.area_id as "areaId",
           sd.class_level as "classLevel", sd.curriculum, sd.institution as "studentInstitution",
           td.institution as "tutorInstitution", td.bio, td.experience_years as "experienceYears",
           td.rate_min as "rateMin", td.rate_max as "rateMax",
           coalesce(td.is_verified, false) as "isVerified", coalesce(td.is_available, true) as "isAvailable",
           coalesce((select array_agg(ts.subject_id::int) from app.tutor_subjects ts where ts.tutor_id = p.id), '{}') as "subjectIds",
           p.show_on_map as "showOnMap", p.location_updated_at as "locationUpdatedAt"
    from app.profiles p
    left join app.student_details sd on sd.profile_id = p.id
    left join app.tutor_details  td on td.profile_id = p.id
    where p.id = ${userId}`));
}

// ── student: my posts ──────────────────────────────────────────────────────
export type MyPost = {
  id: string; title: string; areaName: string; classLevel: string; daysPerWeek: number;
  budgetMin: number | null; budgetMax: number | null; tutorGender: string | null; details: string | null;
  status: 'open' | 'closed'; createdAt: string; subjectNames: string[];
  applicationCount: number; pendingCount: number;
};

const POST_COLUMNS = sql`
  tp.id, tp.title, a.name_en as "areaName", tp.class_level as "classLevel", tp.days_per_week as "daysPerWeek",
  tp.budget_min as "budgetMin", tp.budget_max as "budgetMax", tp.tutor_gender as "tutorGender",
  tp.details, tp.status, tp.created_at as "createdAt",
  coalesce((select array_agg(s.name_en order by s.name_en) from app.post_subjects ps
            join app.subjects s on s.id = ps.subject_id where ps.post_id = tp.id), '{}') as "subjectNames",
  (select count(*)::int from app.applications ap where ap.post_id = tp.id) as "applicationCount",
  (select count(*)::int from app.applications ap where ap.post_id = tp.id and ap.status = 'pending') as "pendingCount"`;

export async function listMyPosts(studentId: string): Promise<MyPost[]> {
  return withUser(studentId, (tx) => rows<MyPost>(tx, sql`
    select ${POST_COLUMNS} from app.tuition_posts tp join app.areas a on a.id = tp.area_id
    where tp.student_id = ${studentId}
    order by (tp.status = 'open') desc, tp.created_at desc`));
}

export type PostApplication = {
  id: string; tutorId: string; message: string | null; status: string; createdAt: string;
  initiatedBy: 'tutor' | 'student'; // 'student' = the student invited this tutor
  tutorName: string | null; avgRating: number | null; reviewCount: number; isVerified: boolean;
  institution: string | null; phone: string | null;
};

export async function getMyPost(studentId: string, postId: string) {
  return withUser(studentId, async (tx) => {
    const post = await one<MyPost>(tx, sql`
      select ${POST_COLUMNS} from app.tuition_posts tp join app.areas a on a.id = tp.area_id
      where tp.id = ${postId} and tp.student_id = ${studentId}`);
    if (!post) return null;

    // Tutor details come from the public tutor view; the phone comes from
    // profiles, which row-level security only reveals for an ACCEPTED tutor.
    const applications = await rows<PostApplication>(tx, sql`
      select ap.id, ap.tutor_id as "tutorId", ap.message, ap.status, ap.created_at as "createdAt",
             ap.initiated_by as "initiatedBy",
             pt.full_name as "tutorName", pt.avg_rating::float as "avgRating", coalesce(pt.review_count, 0) as "reviewCount",
             coalesce(pt.is_verified, false) as "isVerified", pt.institution,
             pr.phone
      from app.applications ap
      left join app.public_tutors pt on pt.tutor_id = ap.tutor_id
      left join app.profiles pr on pr.id = ap.tutor_id
      where ap.post_id = ${postId}
      order by (ap.status = 'accepted') desc, (ap.status = 'pending') desc, ap.created_at`);

    // Tutors scored against THIS request (map_for_me with the request id), best match first.
    const matching = post.status === 'open'
      ? await rows<TutorCard>(tx, sql`
          select ${TUTOR_CARD_FIELDS}, m.score, m.reasons, m.distance_km as "distanceKm"
          from app.map_for_me(null, null, null, null, ${postId}::uuid) m
          join app.public_tutors pt on pt.tutor_id = m.pin_id
          where m.pin_kind = 'tutor'
          order by m.score desc, m.distance_km asc nulls last
          limit 12`)
      : [];
    return { post, applications, matching };
  });
}

// ── tutors (public) ────────────────────────────────────────────────────────
export type TutorCard = {
  tutorId: string; fullName: string; gender: string | null; areaName: string | null; institution: string | null;
  bio: string | null; experienceYears: number | null; rateMin: number | null; rateMax: number | null;
  isVerified: boolean; subjectNames: string[]; avgRating: number | null; reviewCount: number;
  classesTaught: number;
  // Present when the list is scored for the viewer (map and matching lists)
  score?: number; reasons?: string[]; distanceKm?: number | null;
};
const TUTOR_CARD_FIELDS = sql`
  pt.tutor_id as "tutorId", pt.full_name as "fullName", pt.gender, pt.area_name as "areaName", pt.institution,
  pt.bio, pt.experience_years as "experienceYears", pt.rate_min as "rateMin", pt.rate_max as "rateMax",
  pt.is_verified as "isVerified", pt.subject_names as "subjectNames",
  pt.avg_rating::float as "avgRating", pt.review_count as "reviewCount", pt.classes_taught as "classesTaught"`;

export async function searchTutors(viewerId: string | null, f: { areaId?: number; subjectId?: number; verifiedOnly?: boolean }) {
  return withUser(viewerId, (tx) => rows<TutorCard>(tx, sql`
    select ${TUTOR_CARD_FIELDS} from app.public_tutors pt
    where pt.is_available
      ${f.areaId ? sql`and pt.area_id = ${f.areaId}` : sql``}
      ${f.subjectId ? sql`and ${f.subjectId}::smallint = any(pt.subject_ids)` : sql``}
      ${f.verifiedOnly ? sql`and pt.is_verified` : sql``}
    order by pt.is_verified desc, pt.avg_rating desc nulls last, pt.review_count desc, pt.full_name
    limit 60`));
}

export type TutorReview = { rating: number; comment: string | null; createdAt: string };

export async function getTutorProfile(viewerId: string | null, tutorId: string) {
  return withUser(viewerId, async (tx) => {
    const tutor = await one<TutorCard & { isAvailable: boolean }>(tx, sql`
      select ${TUTOR_CARD_FIELDS}, pt.is_available as "isAvailable" from app.public_tutors pt where pt.tutor_id = ${tutorId}`);
    if (!tutor) return null;
    const reviews = await rows<TutorReview>(tx, sql`
      select rating, comment, created_at as "createdAt" from app.public_reviews
      where tutor_id = ${tutorId} order by created_at desc limit 20`);
    return { tutor, reviews };
  });
}

// ── tutor: feed, a post, my applications ───────────────────────────────────
export type FeedPost = {
  postId: string; title: string; areaName: string; classLevel: string; daysPerWeek: number;
  budgetMin: number | null; budgetMax: number | null; tutorGender: string | null; details: string | null;
  createdAt: string; subjectNames: string[]; applicationCount: number;
  score?: number; reasons?: string[]; distanceKm?: number | null;
};
const FEED_FIELDS = sql`
  op.post_id as "postId", op.title, op.area_name as "areaName", op.class_level as "classLevel",
  op.days_per_week as "daysPerWeek", op.budget_min as "budgetMin", op.budget_max as "budgetMax",
  op.tutor_gender as "tutorGender", op.details, op.created_at as "createdAt",
  op.subject_names as "subjectNames", op.application_count as "applicationCount"`;

/** Open requests that fit this tutor, best match first (score out of 100, with the reasons). */
export async function tutorFeed(tutorId: string): Promise<FeedPost[]> {
  return withUser(tutorId, (tx) => rows<FeedPost>(tx, sql`
    select ${FEED_FIELDS}, m.score, m.reasons, m.distance_km as "distanceKm"
    from app.map_for_me() m
    join app.open_posts op on op.post_id = m.pin_id
    where m.pin_kind = 'request'
    order by m.score desc, m.distance_km asc nulls last, op.created_at desc
    limit 50`));
}

export type TutorPostView = FeedPost & { status: string; myApplicationId: string | null; myApplicationStatus: string | null };

export async function getPostForTutor(tutorId: string, postId: string): Promise<TutorPostView | null> {
  return withUser(tutorId, async (tx) => {
    const mine = await one<{ id: string; status: string }>(tx, sql`
      select id, status from app.applications where post_id = ${postId} and tutor_id = ${tutorId}`);

    // Open posts come from the anonymous-safe view; a post the tutor already
    // applied to stays readable (even once closed) through their own application.
    const open = await one<FeedPost>(tx, sql`select ${FEED_FIELDS} from app.open_posts op where op.post_id = ${postId}`);
    if (open) {
      return { ...open, status: 'open', myApplicationId: mine?.id ?? null, myApplicationStatus: mine?.status ?? null };
    }
    if (!mine) return null;
    const closed = await one<FeedPost>(tx, sql`
      select tp.id as "postId", tp.title, a.name_en as "areaName", tp.class_level as "classLevel",
             tp.days_per_week as "daysPerWeek", tp.budget_min as "budgetMin", tp.budget_max as "budgetMax",
             tp.tutor_gender as "tutorGender", tp.details, tp.created_at as "createdAt",
             coalesce((select array_agg(s.name_en order by s.name_en) from app.post_subjects ps
                       join app.subjects s on s.id = ps.subject_id where ps.post_id = tp.id), '{}') as "subjectNames",
             (select count(*)::int from app.applications x where x.post_id = tp.id) as "applicationCount"
      from app.tuition_posts tp join app.areas a on a.id = tp.area_id where tp.id = ${postId}`);
    return closed ? { ...closed, status: 'closed', myApplicationId: mine.id, myApplicationStatus: mine.status } : null;
  });
}

export type MyApplication = {
  id: string; status: string; message: string | null; createdAt: string;
  initiatedBy: 'tutor' | 'student'; // 'student' = a student invited me
  postId: string; postTitle: string; areaName: string; classLevel: string; postStatus: string;
};

export async function listMyApplications(tutorId: string): Promise<MyApplication[]> {
  return withUser(tutorId, (tx) => rows<MyApplication>(tx, sql`
    select ap.id, ap.status, ap.message, ap.created_at as "createdAt", ap.initiated_by as "initiatedBy",
           tp.id as "postId", tp.title as "postTitle", a.name_en as "areaName",
           tp.class_level as "classLevel", tp.status as "postStatus"
    from app.applications ap
    join app.tuition_posts tp on tp.id = ap.post_id
    join app.areas a on a.id = tp.area_id
    where ap.tutor_id = ${tutorId}
    order by (ap.status = 'pending' and ap.initiated_by = 'student') desc,   -- invitations waiting for me first
             (ap.status = 'accepted') desc, (ap.status = 'pending') desc, ap.created_at desc`));
}

// ── map ────────────────────────────────────────────────────────────────────
export type MapPin = {
  kind: 'tutor' | 'request'; id: string; title: string; subtitle: string | null;
  lat: number; lng: number;
  exact: boolean;            // false = shown at the centre of the person's/request's AREA, not a precise spot
  distanceKm: number | null; score: number; reasons: string[];
  isVerified: boolean; avgRating: number | null; reviewCount: number;
  rangeMin: number | null; rangeMax: number | null;   // tutor: fee range, request: budget range
  subjectNames: string[]; areaName: string | null;
};

export type MapFilters = { lat?: number | null; lng?: number | null; radiusKm?: number | null; subjectId?: number | null };

/** Everything on the map for this user: tutors for a student, requests for a tutor. */
export async function mapPins(userId: string, f: MapFilters = {}): Promise<MapPin[]> {
  return withUser(userId, (tx) => rows<MapPin>(tx, sql`
    select pin_kind as kind, pin_id as id, pin_title as title, pin_subtitle as subtitle,
           pin_lat as lat, pin_lng as lng, pin_exact as exact,
           distance_km as "distanceKm", score, reasons,
           is_verified as "isVerified", avg_rating::float as "avgRating", review_count as "reviewCount",
           range_min as "rangeMin", range_max as "rangeMax", subject_names as "subjectNames", area_name as "areaName"
    from app.map_for_me(${f.lat ?? null}::double precision, ${f.lng ?? null}::double precision,
                        ${f.radiusKm ?? null}::double precision, ${f.subjectId ?? null}::smallint, null::uuid)`));
}

/** A student's open requests (for choosing which one to invite a tutor to). */
export async function myOpenPosts(studentId: string): Promise<Array<{ id: string; title: string }>> {
  return withUser(studentId, (tx) => rows<{ id: string; title: string }>(tx, sql`
    select id, title from app.tuition_posts where student_id = ${studentId} and status = 'open' order by created_at desc`));
}

// ── verification ───────────────────────────────────────────────────────────
export type MyVerification = {
  status: 'pending' | 'approved' | 'rejected'; kind: 'student_id' | 'certificate';
  note: string | null; createdAt: string;
} | null;

/** My most recent verification request (if any). */
export async function myVerification(tutorId: string): Promise<MyVerification> {
  return withUser(tutorId, (tx) => one<NonNullable<MyVerification>>(tx, sql`
    select status, kind, note, created_at as "createdAt" from app.verification_requests
    where tutor_id = ${tutorId} order by created_at desc limit 1`));
}

export type QueueItem = {
  requestId: string; tutorId: string; tutorName: string; institution: string | null;
  kind: 'student_id' | 'certificate'; documentPath: string; createdAt: string;
};

/** Admin: requests waiting for a decision. */
export async function verificationQueue(adminId: string): Promise<QueueItem[]> {
  return withUser(adminId, (tx) => rows<QueueItem>(tx, sql`
    select request_id as "requestId", tutor_id as "tutorId", tutor_name as "tutorName", institution,
           kind, document_path as "documentPath", created_at as "createdAt"
    from app.admin_verification_queue()`));
}

// ── classes ────────────────────────────────────────────────────────────────
export type ClassSession = {
  id: string; applicationId: string; postTitle: string; partnerName: string | null; iAmStudent: boolean;
  scheduledAt: string; endsAt: string; durationMinutes: number; kind: 'demo' | 'regular';
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  startedAt: string | null; checkedInAt: string | null; completedAt: string | null;
};

/** My classes (all of them, or those of one conversation), soonest first. The check-in code is never selectable. */
export async function myClasses(userId: string, applicationId?: string): Promise<ClassSession[]> {
  return withUser(userId, (tx) => classesIn(tx, userId, applicationId));
}

/** Classes AND agreements in one database round trip (the chat and classes pages need both). */
export async function myClassesAndAgreements(userId: string, applicationId?: string): Promise<{ classes: ClassSession[]; agreements: Agreement[] }> {
  return withUser(userId, async (tx) => {
    const classes = await classesIn(tx, userId, applicationId);   // first: it tops up the calendar
    return { classes, agreements: await agreementsIn(tx, userId, applicationId) };
  });
}

async function classesIn(tx: Tx, userId: string, applicationId?: string): Promise<ClassSession[]> {
    // Agreements put their weekly classes on the calendar 4 weeks ahead; top that up first.
    await tx.execute(sql`select app.sync_my_agreement_classes()`);
    return rows<ClassSession>(tx, sql`
    select cs.id, cs.application_id as "applicationId", tp.title as "postTitle", pr.full_name as "partnerName",
           (tp.student_id = ${userId}) as "iAmStudent",
           cs.scheduled_at as "scheduledAt", cs.ends_at as "endsAt", cs.duration_minutes as "durationMinutes",
           cs.kind, cs.status, cs.started_at as "startedAt", cs.checked_in_at as "checkedInAt", cs.completed_at as "completedAt"
    from app.class_sessions cs
    join app.applications a on a.id = cs.application_id
    join app.tuition_posts tp on tp.id = a.post_id
    left join app.profiles pr on pr.id = case when tp.student_id = ${userId} then a.tutor_id else tp.student_id end
    where ${applicationId ? sql`cs.application_id = ${applicationId}::uuid` : sql`true`}
    order by cs.scheduled_at asc
    limit 200`);
}

// ── agreements ─────────────────────────────────────────────────────────────
export type AgreementStatus = 'proposed' | 'active' | 'declined' | 'withdrawn' | 'ended';
export type Agreement = {
  id: string; applicationId: string; status: AgreementStatus; postTitle: string; partnerName: string | null;
  iAmStudent: boolean; proposedByMe: boolean; endedByMe: boolean;
  monthlyFee: number; days: number[]; classTime: string; durationMinutes: number; startDate: string; notes: string | null;
  createdAt: string; endedAt: string | null; endReason: string | null;
  heldThisMonth: number; plannedThisMonth: number; nextClassAt: string | null;
  /** Fee record, newest month first (only filled in for one conversation's agreements). */
  months: FeeMonth[];
};
export type FeeMonth = {
  month: string; label: string; held: number; planned: number;
  paymentId: string | null; amount: number | null; method: string | null;
  status: 'paid' | 'confirmed' | 'disputed' | null;
};

/**
 * My agreements (of one conversation, or all), newest first. "This month" is the
 * Dhaka calendar month; planned = classes on the calendar this month that were
 * not cancelled.
 */
export async function myAgreements(userId: string, applicationId?: string): Promise<Agreement[]> {
  return withUser(userId, (tx) => agreementsIn(tx, userId, applicationId));
}

async function agreementsIn(tx: Tx, userId: string, applicationId?: string): Promise<Agreement[]> {
  const list = await rows<Omit<Agreement, 'months'>>(tx, sql`
    select g.id, g.application_id as "applicationId", g.status, tp.title as "postTitle", pr.full_name as "partnerName",
           (g.student_id = ${userId}) as "iAmStudent", (g.proposed_by = ${userId}) as "proposedByMe",
           (g.ended_by is not distinct from ${userId}::uuid) as "endedByMe",
           g.monthly_fee as "monthlyFee", g.days::int[] as days, to_char(g.class_time, 'HH24:MI') as "classTime",
           g.duration_minutes as "durationMinutes", to_char(g.start_date, 'YYYY-MM-DD') as "startDate", g.notes,
           g.created_at as "createdAt", g.ended_at as "endedAt", g.end_reason as "endReason",
           coalesce(m.held, 0)::int as "heldThisMonth", coalesce(m.planned, 0)::int as "plannedThisMonth",
           (select min(cs.scheduled_at) from app.class_sessions cs
             where cs.agreement_id = g.id and cs.status = 'scheduled' and cs.scheduled_at > now()) as "nextClassAt"
    from app.agreements g
    join app.applications a on a.id = g.application_id
    join app.tuition_posts tp on tp.id = a.post_id
    left join app.profiles pr on pr.id = case when g.student_id = ${userId} then g.tutor_id else g.student_id end
    left join lateral (
      select count(*) filter (where cs.status = 'completed') as held,
             count(*) filter (where cs.status <> 'cancelled') as planned
        from app.class_sessions cs
       where cs.agreement_id = g.id
         and date_trunc('month', cs.scheduled_at at time zone 'Asia/Dhaka') = date_trunc('month', now() at time zone 'Asia/Dhaka')
    ) m on true
    where ${applicationId ? sql`g.application_id = ${applicationId}::uuid` : sql`true`}
    order by (g.status in ('proposed', 'active')) desc, g.created_at desc
    limit 50`);
  const withFees = applicationId ? list.filter((g) => g.status === 'active' || g.status === 'ended').map((g) => g.id) : [];
  const months = withFees.length ? await rows<FeeMonth & { agreementId: string }>(tx, sql`
    select g.id as "agreementId", to_char(m.month, 'YYYY-MM-DD') as month, to_char(m.month, 'FMMonth YYYY') as label,
           (select count(*)::int from app.class_sessions cs where cs.agreement_id = g.id and cs.status = 'completed'
               and date_trunc('month', cs.scheduled_at at time zone 'Asia/Dhaka') = m.month) as held,
           (select count(*)::int from app.class_sessions cs where cs.agreement_id = g.id and cs.status <> 'cancelled'
               and date_trunc('month', cs.scheduled_at at time zone 'Asia/Dhaka') = m.month) as planned,
           f.id as "paymentId", f.amount, f.method, f.status
    from app.agreements g
    cross join lateral generate_series(
      date_trunc('month', g.start_date::timestamp),
      case when g.status = 'ended' then date_trunc('month', g.ended_at at time zone 'Asia/Dhaka')
           else date_trunc('month', now() at time zone 'Asia/Dhaka') + interval '1 month' end,
      interval '1 month') as m(month)
    left join app.fee_payments f on f.agreement_id = g.id and f.month = m.month::date
    where g.id = any(${`{${withFees.join(',')}}`}::uuid[])
      -- next month only shows once someone has paid it in advance
      and (m.month <= date_trunc('month', now() at time zone 'Asia/Dhaka') or f.id is not null)
    order by m.month desc`) : [];
  return list.map((g) => ({ ...g, months: months.filter((m) => m.agreementId === g.id).slice(0, 12) }));
}

// ── SOS ────────────────────────────────────────────────────────────────────
export async function mySos(userId: string): Promise<{ alertId: string; startedAt: string } | null> {
  return withUser(userId, (tx) => one<{ alertId: string; startedAt: string }>(tx, sql`
    select alert_id as "alertId", started_at as "startedAt" from app.my_active_sos()`));
}

export type ShellStatus = { alertId: string | null; hasContact: boolean; unread: number };

/** Everything the page frame needs (SOS button, notification bell), in ONE database round trip (it is on every page). */
export async function sosStatus(userId: string): Promise<ShellStatus> {
  return withUser(userId, async (tx) => {
    const r = await one<ShellStatus>(tx, sql`
      select (select alert_id from app.my_active_sos() limit 1) as "alertId",
             exists (select 1 from app.my_emergency_contact() where contact_phone is not null) as "hasContact",
             (select count(*)::int from app.notifications where user_id = ${userId} and read_at is null) as unread`);
    return r ?? { alertId: null, hasContact: false, unread: 0 };
  });
}

// ── notifications ──────────────────────────────────────────────────────────
export type Notice = { id: number; kind: string; title: string; body: string | null; link: string; createdAt: string; isNew: boolean };

export async function unreadCount(userId: string): Promise<number> {
  return withUser(userId, async (tx) => (await one<{ n: number }>(tx, sql`
    select count(*)::int as n from app.notifications where user_id = ${userId} and read_at is null`))?.n ?? 0);
}

/** My latest notifications; opening the list marks them all read (they still show as new this once). */
export async function openNotifications(userId: string): Promise<Notice[]> {
  return withUser(userId, async (tx) => {
    const list = await rows<Notice>(tx, sql`
      select id, kind, title, body, link, created_at as "createdAt", (read_at is null) as "isNew"
      from app.notifications where user_id = ${userId} order by created_at desc limit 60`);
    if (list.some((n) => n.isNew)) await tx.execute(sql`select app.mark_notifications_read()`);
    return list;
  });
}

export async function myEmergencyContact(userId: string): Promise<{ name: string; phone: string } | null> {
  return withUser(userId, (tx) => one<{ name: string; phone: string }>(tx, sql`
    select contact_name as name, contact_phone as phone from app.my_emergency_contact() where contact_phone is not null`));
}

export type SosAlert = {
  alertId: string; userId: string; userName: string; userPhone: string | null; userRole: 'student' | 'tutor';
  emergencyName: string | null; emergencyPhone: string | null; sessionId: string | null;
  status: 'active' | 'resolved'; startedAt: string; resolvedAt: string | null; note: string | null;
  lastLat: number | null; lastLng: number | null; lastPingAt: string | null; pingCount: number;
};

/** Admin: active alerts, and ones closed in the last 24 hours. */
export async function sosFeed(adminId: string): Promise<SosAlert[]> {
  return withUser(adminId, (tx) => rows<SosAlert>(tx, sql`
    select alert_id as "alertId", user_id as "userId", user_name as "userName", user_phone as "userPhone", user_role as "userRole",
           emergency_name as "emergencyName", emergency_phone as "emergencyPhone", session_id as "sessionId", status,
           started_at as "startedAt", resolved_at as "resolvedAt", note,
           last_lat as "lastLat", last_lng as "lastLng", last_ping_at as "lastPingAt", ping_count as "pingCount"
    from app.admin_sos_feed()`));
}

export async function alertTrail(adminId: string, alertId: string): Promise<Array<{ lat: number; lng: number; at: string }>> {
  return withUser(adminId, (tx) => rows<{ lat: number; lng: number; at: string }>(tx, sql`
    select lat, lng, recorded_at as at from app.admin_alert_trail(${alertId}::uuid)`));
}

// ── chat ───────────────────────────────────────────────────────────────────
export type ChatMessage = { id: string; senderId: string; body: string; createdAt: string };
export type Chat = {
  applicationId: string; status: string; postId: string; postTitle: string; studentId: string; tutorId: string;
  initiatedBy: 'tutor' | 'student';
  otherName: string; otherPhone: string | null; otherIsVerified: boolean; otherId: string; blockedByMe: boolean;
  messages: ChatMessage[]; review: { rating: number; comment: string | null } | null;
  canChat: boolean; canReview: boolean;
};

export async function getChat(userId: string, applicationId: string): Promise<Chat | null> {
  return withUser(userId, async (tx) => {
    // Opening the conversation means its notices have been seen.
    await tx.execute(sql`select app.mark_notifications_read(${'/chat/' + applicationId})`);
    const head = await one<{
      applicationId: string; status: string; postId: string; postTitle: string; studentId: string; tutorId: string;
      initiatedBy: 'tutor' | 'student';
    }>(tx, sql`
      select ap.id as "applicationId", ap.status, tp.id as "postId", tp.title as "postTitle",
             tp.student_id as "studentId", ap.tutor_id as "tutorId", ap.initiated_by as "initiatedBy"
      from app.applications ap join app.tuition_posts tp on tp.id = ap.post_id
      where ap.id = ${applicationId} and app.is_party(ap.id)`);
    if (!head) return null;

    const iAmStudent = head.studentId === userId;
    // The other side's name: a tutor is public; a student is only visible to
    // the tutor once accepted (row-level security enforces that, we just ask).
    const other = iAmStudent
      ? await one<{ name: string | null; phone: string | null; verified: boolean }>(tx, sql`
          select coalesce(pt.full_name, pr.full_name) as name, pr.phone, coalesce(pt.is_verified, false) as verified
          from (select ${head.tutorId}::uuid as id) me
          left join app.public_tutors pt on pt.tutor_id = me.id
          left join app.profiles pr on pr.id = me.id`)
      : await one<{ name: string | null; phone: string | null; verified: boolean }>(tx, sql`
          select pr.full_name as name, pr.phone, false as verified from app.profiles pr where pr.id = ${head.studentId}`);

    const messages = await rows<ChatMessage>(tx, sql`
      select id, sender_id as "senderId", body, created_at as "createdAt"
      from app.messages where application_id = ${applicationId} order by created_at`);
    const review = await one<{ rating: number; comment: string | null }>(tx, sql`
      select rating, comment from app.reviews where application_id = ${applicationId}`);
    const otherId = iAmStudent ? head.tutorId : head.studentId;
    const safety = await one<{ canChat: boolean; blockedByMe: boolean }>(tx, sql`
      select app.can_chat(${applicationId}::uuid) as "canChat",
             exists (select 1 from app.blocks where blocker_id = ${userId} and blocked_id = ${otherId}) as "blockedByMe"`);

    return {
      ...head,
      otherName: other?.name ?? (iAmStudent ? 'Tutor' : 'Student'),
      otherPhone: other?.phone ?? null,
      otherIsVerified: other?.verified ?? false,
      messages,
      review,
      otherId,
      blockedByMe: safety?.blockedByMe ?? false,
      // Open while pending/accepted and neither person has blocked the other (the database decides).
      canChat: safety?.canChat ?? false,
      canReview: iAmStudent && head.status === 'accepted' && !review,
    };
  });
}

// ── trust & safety ─────────────────────────────────────────────────────────
export async function myBlocks(userId: string): Promise<{ userId: string; name: string | null; since: string }[]> {
  return withUser(userId, (tx) => rows(tx, sql`
    select b.blocked_id as "userId", pr.full_name as name, b.created_at as since
    from app.blocks b left join app.profiles pr on pr.id = b.blocked_id
    order by b.created_at desc`));
}

export type AdminReport = {
  reportId: string; reporterId: string; reporterName: string | null; reportedId: string; reportedName: string | null;
  reportedRole: 'student' | 'tutor'; reportedSuspended: boolean; reason: string; details: string | null;
  applicationId: string | null; createdAt: string; earlierReports: number;
};
export type AdminStats = Record<'students' | 'tutors' | 'new_this_week' | 'open_requests' | 'active_tuitions' | 'classes_held' | 'open_reports' | 'suspended', number>;

/** Everything the admin moderation section needs, in one round trip. */
export async function adminModeration(adminId: string) {
  return withUser(adminId, async (tx) => {
    const stats = (await one<{ s: AdminStats }>(tx, sql`select app.admin_stats() as s`))!.s;
    const reports = await rows<AdminReport>(tx, sql`
      select report_id as "reportId", reporter_id as "reporterId", reporter_name as "reporterName", reported_id as "reportedId",
             reported_name as "reportedName", reported_role as "reportedRole", reported_suspended as "reportedSuspended",
             reason, details, application_id as "applicationId", created_at as "createdAt", earlier_reports as "earlierReports"
      from app.admin_reports()`);
    const suspended = await rows<{ userId: string; name: string | null; role: string; since: string; reason: string | null }>(tx, sql`
      select user_id as "userId", full_name as name, role, suspended_at as since, reason from app.admin_suspended_users()`);
    const reviews = await rows<{ reviewId: string; tutorId: string; tutorName: string | null; rating: number; comment: string | null; createdAt: string; hidden: boolean }>(tx, sql`
      select review_id as "reviewId", tutor_id as "tutorId", tutor_name as "tutorName", rating, comment, created_at as "createdAt", hidden
      from app.admin_recent_reviews()`);
    return { stats, reports, suspended, reviews };
  });
}
