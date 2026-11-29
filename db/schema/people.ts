/**
 * db/schema/people.ts — accounts and the two role-specific profile tables.
 *
 * `profiles.id` is NOT a plain uuid default — it is the same id as the
 * Supabase `auth.users` row (one-to-one), exactly like v1. There is no
 * FK object to auth.users here because that table lives in the `auth`
 * schema, outside what drizzle-kit manages; the RLS/function migration
 * (0001_rls_and_functions.sql) adds the real
 * `references auth.users(id) on delete cascade` constraint directly.
 */

import { sql } from 'drizzle-orm';
import { uuid, text, boolean, integer, numeric, timestamp, check, unique } from 'drizzle-orm/pg-core';
import {
  appSchema, geography, tsvector, now,
  userRoleEnum, localeEnum, classLevelEnum, curriculumEnum, teachingModeEnum,
  verificationStatusEnum, documentKindEnum,
} from './_shared';
import { areas, subjects } from './reference';

export const profiles = appSchema.table('profiles', {
  id: uuid('id').primaryKey(),
  role: userRoleEnum('role').notNull(),
  fullName: text('full_name').notNull(),
  displayName: text('display_name').notNull(),
  phone: text('phone').notNull().unique(),
  phoneVerifiedAt: timestamp('phone_verified_at', { withTimezone: true }),
  gender: text('gender'),
  locale: localeEnum('locale').notNull().default('bn'),
  areaId: integer('area_id').references(() => areas.id, { onDelete: 'set null' }),
  avatarPath: text('avatar_path'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const familyProfiles = appSchema.table('family_profiles', {
  profileId: uuid('profile_id').primaryKey().references(() => profiles.id, { onDelete: 'cascade' }),
  guardianName: text('guardian_name').notNull(),
  studentName: text('student_name').notNull(),
  classLevel: classLevelEnum('class_level').notNull(),
  curriculum: curriculumEnum('curriculum').notNull(),
  institution: text('institution'),
});

export const tutorProfiles = appSchema.table('tutor_profiles', {
  profileId: uuid('profile_id').primaryKey().references(() => profiles.id, { onDelete: 'cascade' }),
  headline: text('headline'),
  bio: text('bio'),
  institution: text('institution').notNull(),
  department: text('department'),
  educationLevel: text('education_level'),
  experienceYears: numeric('experience_years', { precision: 4, scale: 1 }),
  rateMin: integer('rate_min'),
  rateMax: integer('rate_max'),
  maxStudents: integer('max_students').notNull().default(5),
  accepting: boolean('accepting').notNull().default(true),
  teachingMode: teachingModeEnum('teaching_mode').notNull().default('home'),
  verificationStatus: verificationStatusEnum('verification_status').notNull().default('unverified'),
  // 0–100, recomputed by recompute_reliability(); see 0001 migration.
  reliabilityScore: numeric('reliability_score', { precision: 5, scale: 2 }).notNull().default('0'),
  // PRIVATE — exact location. Never selected by anon/authenticated
  // directly; public listings read from a view that snaps to the area
  // centroid instead (see tutors_public_view in 0001 migration).
  location: geography('location'),
  searchTsv: tsvector('search_tsv'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().default(now),
}, (t) => [
  check('tutor_profiles_rate_check', sql`${t.rateMin} is null or ${t.rateMax} is null or ${t.rateMin} <= ${t.rateMax}`),
  check('tutor_profiles_reliability_check', sql`${t.reliabilityScore} between 0 and 100`),
]);

export const tutorSubjects = appSchema.table('tutor_subjects', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tutorId: uuid('tutor_id').notNull().references(() => tutorProfiles.profileId, { onDelete: 'cascade' }),
  subjectId: integer('subject_id').notNull().references(() => subjects.id, { onDelete: 'restrict' }),
  classLevels: classLevelEnum('class_levels').array().notNull(),
}, (t) => [
  unique('tutor_subjects_tutor_subject_key').on(t.tutorId, t.subjectId),
]);

export const tutorAreas = appSchema.table('tutor_areas', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  tutorId: uuid('tutor_id').notNull().references(() => tutorProfiles.profileId, { onDelete: 'cascade' }),
  areaId: integer('area_id').notNull().references(() => areas.id, { onDelete: 'cascade' }),
  isPrimary: boolean('is_primary').notNull().default(false),
}, (t) => [
  unique('tutor_areas_tutor_area_key').on(t.tutorId, t.areaId),
]);

/**
 * Document FILES, kept out of tutor_profiles/verification jsonb (v1's
 * approach — see Phase 0 audit: those URLs were public and shown to any
 * viewer). storage_path points into a PRIVATE bucket; only the owner and
 * admins can read it, and only via a signed URL issued server-side.
 */
export const verificationDocuments = appSchema.table('verification_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  kind: documentKindEnum('kind').notNull(),
  storagePath: text('storage_path').notNull(),
  status: verificationStatusEnum('status').notNull().default('pending'),
  reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
});

/**
 * University email verification. The code is hashed at rest (code_hash,
 * never the plaintext — v1 stored the plaintext and only ever printed
 * it to console.log, see Phase 0 audit) and checked server-side only.
 */
export const universityVerifications = appSchema.table('university_verifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  domain: text('domain').notNull(),
  codeHash: text('code_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
});

export const emergencyContacts = appSchema.table('emergency_contacts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  relation: text('relation').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
});

export type Profile = typeof profiles.$inferSelect;
export type FamilyProfile = typeof familyProfiles.$inferSelect;
export type TutorProfile = typeof tutorProfiles.$inferSelect;
export type VerificationDocument = typeof verificationDocuments.$inferSelect;
