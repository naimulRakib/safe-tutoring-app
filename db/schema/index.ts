/**
 * db/schema/index.ts
 *
 * TypeScript mirror of the `app` schema, for typed Drizzle queries in server
 * code. The SOURCE OF TRUTH is db/sql/*.sql — change the SQL first, then
 * mirror it here. Never run drizzle-kit generate/push against this file.
 */

import {
  pgSchema, uuid, text, smallint, integer, boolean, timestamp, primaryKey, doublePrecision, customType, date, time, bigint,
} from 'drizzle-orm/pg-core';

export const app = pgSchema('app');

/** PostGIS geography(Point, 4326). Never selected directly: the database only returns it through map_for_me(). */
const geography = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'geography(Point, 4326)';
  },
});

export const userRole = app.enum('user_role', ['student', 'tutor']);
export const gender = app.enum('gender', ['male', 'female']);
export const classLevel = app.enum('class_level', ['primary', 'jsc', 'ssc', 'hsc', 'o_level', 'a_level', 'admission', 'university']);
export const curriculum = app.enum('curriculum', ['bangla_medium', 'english_version', 'english_medium', 'madrasah']);
export const postStatus = app.enum('post_status', ['open', 'closed']);
export const applicationStatus = app.enum('application_status', ['pending', 'accepted', 'rejected', 'withdrawn']);
export const initiator = app.enum('initiator', ['tutor', 'student']);
export const alertStatus = app.enum('alert_status', ['active', 'resolved']);
export const sessionKind = app.enum('session_kind', ['demo', 'regular']);
export const sessionStatus = app.enum('session_status', ['scheduled', 'in_progress', 'completed', 'cancelled']);
export const verificationKind = app.enum('verification_kind', ['student_id', 'certificate']);
export const agreementStatus = app.enum('agreement_status', ['proposed', 'active', 'declined', 'withdrawn', 'ended']);
export const paymentMethod = app.enum('payment_method', ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'other']);
export const paymentStatus = app.enum('payment_status', ['paid', 'confirmed', 'disputed']);
export const verificationStatus = app.enum('verification_status', ['pending', 'approved', 'rejected']);

export const areas = app.table('areas', {
  id: smallint('id').primaryKey(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
});

export const subjects = app.table('subjects', {
  id: smallint('id').primaryKey(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn'),
});

export const profiles = app.table('profiles', {
  id: uuid('id').primaryKey(),
  role: userRole('role').notNull(),
  fullName: text('full_name'),
  phone: text('phone'),
  gender: gender('gender'),
  areaId: smallint('area_id'),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  // Exact location: only set when the user chooses to share it. Not readable directly.
  location: geography('location'),
  showOnMap: boolean('show_on_map').notNull(),
  locationUpdatedAt: timestamp('location_updated_at', { withTimezone: true }),
  isAdmin: boolean('is_admin').notNull(), // set only by the owner (npm run admin:grant); users cannot write it
  emergencyName: text('emergency_name'),   // private: only readable through my_emergency_contact() / the admin SOS feed
  emergencyPhone: text('emergency_phone'),
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),   // set by an admin; the person can do nothing new
  suspendedReason: text('suspended_reason'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),       // the person deleted their account (data wiped)
});

export const studentDetails = app.table('student_details', {
  profileId: uuid('profile_id').primaryKey(),
  role: userRole('role').notNull(),
  classLevel: classLevel('class_level'),
  curriculum: curriculum('curriculum'),
  institution: text('institution'),
});

export const tutorDetails = app.table('tutor_details', {
  profileId: uuid('profile_id').primaryKey(),
  role: userRole('role').notNull(),
  institution: text('institution'),
  bio: text('bio'),
  experienceYears: smallint('experience_years'),
  rateMin: integer('rate_min'),
  rateMax: integer('rate_max'),
  isVerified: boolean('is_verified').notNull(),
  isAvailable: boolean('is_available').notNull(),
});

export const tutorSubjects = app.table('tutor_subjects', {
  tutorId: uuid('tutor_id').notNull(),
  subjectId: smallint('subject_id').notNull(),
}, (t) => [primaryKey({ columns: [t.tutorId, t.subjectId] })]);

export const tuitionPosts = app.table('tuition_posts', {
  id: uuid('id').primaryKey(),
  studentId: uuid('student_id').notNull(),
  title: text('title').notNull(),
  areaId: smallint('area_id').notNull(),
  classLevel: classLevel('class_level').notNull(),
  daysPerWeek: smallint('days_per_week').notNull(),
  budgetMin: integer('budget_min'),
  budgetMax: integer('budget_max'),
  tutorGender: gender('tutor_gender'),
  details: text('details'),
  status: postStatus('status').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  location: geography('location'), // optional exact tutoring place; not readable directly
});

export const postSubjects = app.table('post_subjects', {
  postId: uuid('post_id').notNull(),
  subjectId: smallint('subject_id').notNull(),
}, (t) => [primaryKey({ columns: [t.postId, t.subjectId] })]);

export const applications = app.table('applications', {
  id: uuid('id').primaryKey(),
  postId: uuid('post_id').notNull(),
  tutorId: uuid('tutor_id').notNull(),
  message: text('message'),
  status: applicationStatus('status').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  initiatedBy: initiator('initiated_by').notNull(), // who started it: the tutor applied, or the student invited
});

export const messages = app.table('messages', {
  id: uuid('id').primaryKey(),
  applicationId: uuid('application_id').notNull(),
  senderId: uuid('sender_id').notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});

export const reviews = app.table('reviews', {
  id: uuid('id').primaryKey(),
  applicationId: uuid('application_id').notNull(),
  rating: smallint('rating').notNull(),
  comment: text('comment'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),   // hidden by an admin: not shown, not counted
  hiddenBy: uuid('hidden_by'),
});

export const reportReason = app.enum('report_reason', ['harassment', 'fake_profile', 'scam', 'inappropriate', 'no_show', 'other']);
export const reportStatus = app.enum('report_status', ['open', 'resolved', 'dismissed']);

/** Who blocked whom. No messages, applications, invitations or terms between them. */
export const blocks = app.table('blocks', {
  blockerId: uuid('blocker_id').notNull(),
  blockedId: uuid('blocked_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
}, (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })]);

/** Reports about a person, for admins. */
export const reports = app.table('reports', {
  id: uuid('id').primaryKey(),
  reporterId: uuid('reporter_id').notNull(),
  reportedId: uuid('reported_id').notNull(),
  applicationId: uuid('application_id'),
  reason: reportReason('reason').notNull(),
  details: text('details'),
  status: reportStatus('status').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  resolvedBy: uuid('resolved_by'),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  adminNote: text('admin_note'),
});

export const verificationRequests = app.table('verification_requests', {
  id: uuid('id').primaryKey(),
  tutorId: uuid('tutor_id').notNull(),
  kind: verificationKind('kind').notNull(),
  documentPath: text('document_path').notNull(), // path in the private "verification" storage bucket
  status: verificationStatus('status').notNull(),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  reviewedBy: uuid('reviewed_by'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
});

export const classSessions = app.table('class_sessions', {
  id: uuid('id').primaryKey(),
  applicationId: uuid('application_id').notNull(),
  tutorId: uuid('tutor_id').notNull(),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  durationMinutes: smallint('duration_minutes').notNull(),
  kind: sessionKind('kind').notNull(),
  status: sessionStatus('status').notNull(),
  codeHash: text('code_hash'), // hash of the check-in code; not readable by users
  codeAttempts: smallint('code_attempts').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  agreementId: uuid('agreement_id'), // set when the class was put on the calendar by an agreement
});

/** What the student and tutor agreed. Changed only through propose/respond/end_agreement(). */
export const agreements = app.table('agreements', {
  id: uuid('id').primaryKey(),
  applicationId: uuid('application_id').notNull(),
  tutorId: uuid('tutor_id').notNull(),
  studentId: uuid('student_id').notNull(),
  monthlyFee: integer('monthly_fee').notNull(),             // taka
  days: smallint('days').array().notNull(),                 // 0 = Sunday ... 6 = Saturday
  classTime: time('class_time').notNull(),                  // Dhaka time
  durationMinutes: smallint('duration_minutes').notNull(),
  startDate: date('start_date').notNull(),
  notes: text('notes'),
  status: agreementStatus('status').notNull(),
  proposedBy: uuid('proposed_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  endedBy: uuid('ended_by'),
  endReason: text('end_reason'),
});

export const safetyAlerts = app.table('safety_alerts', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull(),
  sessionId: uuid('session_id'),
  status: alertStatus('status').notNull(),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedBy: uuid('resolved_by'),
});

export const safetyPings = app.table('safety_pings', {
  id: integer('id').primaryKey(),
  alertId: uuid('alert_id').notNull(),
  location: geography('location').notNull(), // not readable directly; admins use admin_alert_trail()
  recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
});

/** Monthly fee record of an agreement. Changed only through record_fee_payment() / confirm_fee_payment(). */
export const feePayments = app.table('fee_payments', {
  id: uuid('id').primaryKey(),
  agreementId: uuid('agreement_id').notNull(),
  month: date('month').notNull(),                 // first day of the month it pays for
  amount: integer('amount').notNull(),            // taka
  method: paymentMethod('method').notNull(),
  note: text('note'),
  status: paymentStatus('status').notNull(),      // paid (waiting for the tutor), confirmed, disputed
  markedBy: uuid('marked_by').notNull(),
  markedAt: timestamp('marked_at', { withTimezone: true }).notNull(),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
});

/** Written only by database triggers; users read their own and mark them read. */
export const notifications = app.table('notifications', {
  id: bigint('id', { mode: 'number' }).primaryKey(),
  userId: uuid('user_id').notNull(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  body: text('body'),
  link: text('link').notNull(),          // a page on this site, e.g. /chat/<id>
  refId: uuid('ref_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  readAt: timestamp('read_at', { withTimezone: true }),
});

export const schemaMigrations = app.table('schema_migrations', {
  name: text('name').primaryKey(),
  sha256: text('sha256').notNull(),
  appliedAt: timestamp('applied_at', { withTimezone: true }).notNull(),
});

export type Role = (typeof userRole.enumValues)[number];
export type Profile = typeof profiles.$inferSelect;
export type TutorDetails = typeof tutorDetails.$inferSelect;
export type StudentDetails = typeof studentDetails.$inferSelect;
export type TuitionPost = typeof tuitionPosts.$inferSelect;
export type Application = typeof applications.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type Agreement = typeof agreements.$inferSelect;
