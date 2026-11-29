/**
 * lib/portal/queries.ts — every read the portals need.
 *
 * Each function takes the user id from requireUser()/requirePage() and runs as
 * that user through withUser(), so row-level security decides what comes back.
 * Rows are aliased to camelCase in SQL, so results map straight to the types.
 */
import 'server-only';
import { sql } from 'drizzle-orm';
import { withUser, rows, one } from './db';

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
};

export async function getMyProfile(userId: string): Promise<MyProfile | null> {
  return withUser(userId, (tx) => one<MyProfile>(tx, sql`
    select p.id, p.role, p.full_name as "fullName", p.phone, p.gender, p.area_id as "areaId",
           sd.class_level as "classLevel", sd.curriculum, sd.institution as "studentInstitution",
           td.institution as "tutorInstitution", td.bio, td.experience_years as "experienceYears",
           td.rate_min as "rateMin", td.rate_max as "rateMax",
           coalesce(td.is_verified, false) as "isVerified", coalesce(td.is_available, true) as "isAvailable",
           coalesce((select array_agg(ts.subject_id::int) from app.tutor_subjects ts where ts.tutor_id = p.id), '{}') as "subjectIds"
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
             pt.full_name as "tutorName", pt.avg_rating::float as "avgRating", coalesce(pt.review_count, 0) as "reviewCount",
             coalesce(pt.is_verified, false) as "isVerified", pt.institution,
             pr.phone
      from app.applications ap
      left join app.public_tutors pt on pt.tutor_id = ap.tutor_id
      left join app.profiles pr on pr.id = ap.tutor_id
      where ap.post_id = ${postId}
      order by (ap.status = 'accepted') desc, (ap.status = 'pending') desc, ap.created_at`);

    const matching = post.status === 'open'
      ? await rows<TutorCard>(tx, sql`select ${TUTOR_CARD_FIELDS} from app.matching_tutors_for_post(${postId}) pt`)
      : [];
    return { post, applications, matching };
  });
}

// ── tutors (public) ────────────────────────────────────────────────────────
export type TutorCard = {
  tutorId: string; fullName: string; gender: string | null; areaName: string | null; institution: string | null;
  bio: string | null; experienceYears: number | null; rateMin: number | null; rateMax: number | null;
  isVerified: boolean; subjectNames: string[]; avgRating: number | null; reviewCount: number;
};
const TUTOR_CARD_FIELDS = sql`
  pt.tutor_id as "tutorId", pt.full_name as "fullName", pt.gender, pt.area_name as "areaName", pt.institution,
  pt.bio, pt.experience_years as "experienceYears", pt.rate_min as "rateMin", pt.rate_max as "rateMax",
  pt.is_verified as "isVerified", pt.subject_names as "subjectNames",
  pt.avg_rating::float as "avgRating", pt.review_count as "reviewCount"`;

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
};
const FEED_FIELDS = sql`
  op.post_id as "postId", op.title, op.area_name as "areaName", op.class_level as "classLevel",
  op.days_per_week as "daysPerWeek", op.budget_min as "budgetMin", op.budget_max as "budgetMax",
  op.tutor_gender as "tutorGender", op.details, op.created_at as "createdAt",
  op.subject_names as "subjectNames", op.application_count as "applicationCount"`;

export async function tutorFeed(tutorId: string): Promise<FeedPost[]> {
  return withUser(tutorId, (tx) => rows<FeedPost>(tx, sql`select ${FEED_FIELDS} from app.matching_posts_for_me() op`));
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
  postId: string; postTitle: string; areaName: string; classLevel: string; postStatus: string;
};

export async function listMyApplications(tutorId: string): Promise<MyApplication[]> {
  return withUser(tutorId, (tx) => rows<MyApplication>(tx, sql`
    select ap.id, ap.status, ap.message, ap.created_at as "createdAt",
           tp.id as "postId", tp.title as "postTitle", a.name_en as "areaName",
           tp.class_level as "classLevel", tp.status as "postStatus"
    from app.applications ap
    join app.tuition_posts tp on tp.id = ap.post_id
    join app.areas a on a.id = tp.area_id
    where ap.tutor_id = ${tutorId}
    order by (ap.status = 'accepted') desc, (ap.status = 'pending') desc, ap.created_at desc`));
}

// ── chat ───────────────────────────────────────────────────────────────────
export type ChatMessage = { id: string; senderId: string; body: string; createdAt: string };
export type Chat = {
  applicationId: string; status: string; postId: string; postTitle: string; studentId: string; tutorId: string;
  otherName: string; otherPhone: string | null; otherIsVerified: boolean;
  messages: ChatMessage[]; review: { rating: number; comment: string | null } | null;
  canChat: boolean; canReview: boolean;
};

export async function getChat(userId: string, applicationId: string): Promise<Chat | null> {
  return withUser(userId, async (tx) => {
    const head = await one<{
      applicationId: string; status: string; postId: string; postTitle: string; studentId: string; tutorId: string;
    }>(tx, sql`
      select ap.id as "applicationId", ap.status, tp.id as "postId", tp.title as "postTitle",
             tp.student_id as "studentId", ap.tutor_id as "tutorId"
      from app.applications ap join app.tuition_posts tp on tp.id = ap.post_id
      where ap.id = ${applicationId} and app.is_party(ap.id)`);
    if (!head) return null;

    const iAmStudent = head.studentId === userId;
    // The other side's name: a tutor is public; a student is only visible to
    // the tutor once accepted (row-level security enforces that, we just ask).
    const other = iAmStudent
      ? await one<{ name: string | null; phone: string | null; verified: boolean }>(tx, sql`
          select pt.full_name as name, pr.phone, coalesce(pt.is_verified, false) as verified
          from app.public_tutors pt left join app.profiles pr on pr.id = pt.tutor_id
          where pt.tutor_id = ${head.tutorId}`)
      : await one<{ name: string | null; phone: string | null; verified: boolean }>(tx, sql`
          select pr.full_name as name, pr.phone, false as verified from app.profiles pr where pr.id = ${head.studentId}`);

    const messages = await rows<ChatMessage>(tx, sql`
      select id, sender_id as "senderId", body, created_at as "createdAt"
      from app.messages where application_id = ${applicationId} order by created_at`);
    const review = await one<{ rating: number; comment: string | null }>(tx, sql`
      select rating, comment from app.reviews where application_id = ${applicationId}`);

    return {
      ...head,
      otherName: other?.name ?? (iAmStudent ? 'Tutor' : 'Student'),
      otherPhone: other?.phone ?? null,
      otherIsVerified: other?.verified ?? false,
      messages,
      review,
      canChat: head.status === 'pending' || head.status === 'accepted',
      canReview: iAmStudent && head.status === 'accepted' && !review,
    };
  });
}
