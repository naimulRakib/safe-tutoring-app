/**
 * db/schema/marketplace.ts — tuition requests, applications, chat.
 *
 * `applications` is the ONE table that replaces v1's two separate,
 * never-merged pipelines (`applications` + `job_applications` — see the
 * Phase 0/plan audit: a job hire never reached a contract). A tutor can
 * either apply to an open request, or a family can invite a tutor
 * directly with no request (`request_id` is nullable for that case).
 */

import { sql } from 'drizzle-orm';
import { uuid, text, integer, timestamp, unique, check } from 'drizzle-orm/pg-core';
import {
  appSchema, geography, now,
  classLevelEnum, curriculumEnum, teachingModeEnum, genderPrefEnum,
  requestStatusEnum, initiatedByEnum, applicationStatusEnum,
} from './_shared';
import { areas, subjects } from './reference';
import { profiles } from './people';

export const tuitionRequests = appSchema.table('tuition_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  familyId: uuid('family_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  classLevel: classLevelEnum('class_level').notNull(),
  curriculum: curriculumEnum('curriculum').notNull(),
  areaId: integer('area_id').notNull().references(() => areas.id, { onDelete: 'restrict' }),
  // PRIVATE — exact location. Public listings use areaId's centroid.
  location: geography('location'),
  daysPerWeek: integer('days_per_week').notNull(),
  minutesPerClass: integer('minutes_per_class').notNull(),
  budgetMin: integer('budget_min'),
  budgetMax: integer('budget_max'),
  tutorGenderPref: genderPrefEnum('tutor_gender_pref').notNull().default('any'),
  mode: teachingModeEnum('mode').notNull().default('home'),
  status: requestStatusEnum('status').notNull().default('open'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
}, (t) => [
  check('tuition_requests_budget_check', sql`${t.budgetMin} is null or ${t.budgetMax} is null or ${t.budgetMin} <= ${t.budgetMax}`),
  check('tuition_requests_days_check', sql`${t.daysPerWeek} between 1 and 7`),
]);

export const requestSubjects = appSchema.table('request_subjects', {
  requestId: uuid('request_id').notNull().references(() => tuitionRequests.id, { onDelete: 'cascade' }),
  subjectId: integer('subject_id').notNull().references(() => subjects.id, { onDelete: 'restrict' }),
}, (t) => [
  unique('request_subjects_request_subject_key').on(t.requestId, t.subjectId),
]);

export const applications = appSchema.table('applications', {
  id: uuid('id').primaryKey().defaultRandom(),
  requestId: uuid('request_id').references(() => tuitionRequests.id, { onDelete: 'cascade' }),
  familyId: uuid('family_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  tutorId: uuid('tutor_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  initiatedBy: initiatedByEnum('initiated_by').notNull(),
  message: text('message'),
  status: applicationStatusEnum('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
}, (t) => [
  unique('applications_request_tutor_key').on(t.requestId, t.tutorId),
]);

export const conversations = appSchema.table('conversations', {
  id: uuid('id').primaryKey().defaultRandom(),
  applicationId: uuid('application_id').notNull().references(() => applications.id, { onDelete: 'cascade' }).unique(),
  familyId: uuid('family_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  tutorId: uuid('tutor_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  // NULL until both sides accept — gates showing phone/exact address.
  // See unlock_contact() in the 0001 migration.
  contactUnlockedAt: timestamp('contact_unlocked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
});

export const messages = appSchema.table('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  senderId: uuid('sender_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
  readAt: timestamp('read_at', { withTimezone: true }),
});

export type TuitionRequest = typeof tuitionRequests.$inferSelect;
export type Application = typeof applications.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
