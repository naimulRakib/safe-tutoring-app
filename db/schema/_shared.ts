/**
 * db/schema/_shared.ts
 *
 * Shared primitives for the ScholarGrid v2 schema: the dedicated Postgres
 * schema, the PostGIS geography custom type, and every pgEnum.
 *
 * WHY A DEDICATED "app" POSTGRES SCHEMA, NOT "public":
 * The live `public` schema already has a v1 table named `applications`,
 * among others. v2 merges `applications` + `job_applications` into one
 * table of the same name. Building v2 in its own Postgres schema keeps
 * it fully additive — zero risk to v1 data, zero naming collisions,
 * reversible in one command (`DROP SCHEMA app CASCADE`) — until a
 * deliberate, verified cutover retires v1 (see migrate-v1-to-v2.ts).
 */

import { sql } from 'drizzle-orm';
import { pgSchema, customType } from 'drizzle-orm/pg-core';

export const appSchema = pgSchema('app');

/** geography(Point, 4326) — metres, not degrees. See db/schema/README.md. */
export const geography = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'geography(Point, 4326)';
  },
});

/**
 * Postgres tsvector — not a built-in drizzle-orm/pg-core column type.
 * Always populated by a GENERATED ALWAYS AS (...) STORED expression or a
 * trigger in the hand-written migration, never written from the app, so
 * no meaningful driver-side JS representation is needed.
 */
export const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

// ---- Enums ------------------------------------------------------------

export const userRoleEnum = appSchema.enum('user_role', ['family', 'tutor', 'admin']);

export const localeEnum = appSchema.enum('locale', ['bn', 'en']);

export const classLevelEnum = appSchema.enum('class_level', [
  'primary', 'jsc', 'ssc', 'hsc', 'o_level', 'a_level', 'admission', 'university',
]);

export const curriculumEnum = appSchema.enum('curriculum', [
  'bangla_medium', 'english_version', 'english_medium', 'madrasah',
]);

export const teachingModeEnum = appSchema.enum('teaching_mode', ['home', 'online', 'both']);

export const genderPrefEnum = appSchema.enum('gender_pref', ['male', 'female', 'any']);

export const verificationStatusEnum = appSchema.enum('verification_status', [
  'unverified', 'pending', 'verified', 'rejected',
]);

export const documentKindEnum = appSchema.enum('document_kind', [
  'nid', 'student_id', 'cv', 'certificate',
]);

export const initiatedByEnum = appSchema.enum('initiated_by', ['tutor_applied', 'family_invited']);

export const applicationStatusEnum = appSchema.enum('application_status', [
  'pending', 'shortlisted', 'accepted', 'declined', 'withdrawn',
]);

export const requestStatusEnum = appSchema.enum('request_status', [
  'open', 'paused', 'filled', 'closed', 'expired',
]);

export const contractStatusEnum = appSchema.enum('contract_status', [
  'proposed', 'active', 'paused', 'ended',
]);

export const sessionKindEnum = appSchema.enum('session_kind', ['demo', 'regular']);

export const sessionStatusEnum = appSchema.enum('session_status', [
  'scheduled', 'checked_in', 'completed', 'missed', 'cancelled', 'overdue',
]);

export const alertStatusEnum = appSchema.enum('alert_status', [
  'active', 'acknowledged', 'resolved', 'false_alarm',
]);

export const reportReasonEnum = appSchema.enum('report_reason', [
  'unsafe_behaviour', 'no_show', 'harassment', 'payment_dispute', 'fake_profile', 'other',
]);

export const reportStatusEnum = appSchema.enum('report_status', ['open', 'reviewing', 'closed']);

export const notificationKindEnum = appSchema.enum('notification_kind', [
  'application_received', 'application_accepted', 'application_declined',
  'new_message', 'session_reminder', 'session_overdue', 'contract_proposed',
  'ledger_due', 'review_received', 'verification_update', 'safety_alert',
]);

/** now(), shared by every table's created_at default. */
export const now = sql`now()`;
