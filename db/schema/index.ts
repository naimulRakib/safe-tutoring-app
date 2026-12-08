/**
 * db/schema/index.ts
 *
 * TypeScript mirror of the `app` schema, for typed Drizzle queries in server
 * code. The SOURCE OF TRUTH is db/sql/*.sql — change the SQL first, then
 * mirror it here. Never run drizzle-kit generate/push against this file.
 */

import {
  pgSchema, uuid, text, smallint, integer, boolean, timestamp, primaryKey, doublePrecision, customType,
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
