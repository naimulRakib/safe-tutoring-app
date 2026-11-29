/**
 * db/schema/lifecycle.ts — contracts, sessions (demo + attendance),
 * the monthly fee ledger, and reviews.
 *
 * `sessions` deliberately covers BOTH the one-off demo class AND every
 * regular attendance record (kind: 'demo' | 'regular'). v1 had these as
 * three separate, half-wired features (appointments' OTP fields,
 * TuitionManager's fake QR code, attendance_logs) that never actually
 * verified anything server-side — see the Phase 0 audit. Here, codes
 * are issued and checked only through issue_session_codes() /
 * verify_session_code() in the 0001 migration; the app never generates
 * or compares a code itself.
 */

import { sql } from 'drizzle-orm';
import { uuid, text, integer, timestamp, unique, check } from 'drizzle-orm/pg-core';
import { appSchema, geography, now, contractStatusEnum, sessionKindEnum, sessionStatusEnum } from './_shared';
import { applications } from './marketplace';
import { profiles } from './people';

export const contracts = appSchema.table('contracts', {
  id: uuid('id').primaryKey().defaultRandom(),
  applicationId: uuid('application_id').notNull().references(() => applications.id, { onDelete: 'restrict' }).unique(),
  familyId: uuid('family_id').notNull().references(() => profiles.id, { onDelete: 'restrict' }),
  tutorId: uuid('tutor_id').notNull().references(() => profiles.id, { onDelete: 'restrict' }),
  monthlyFee: integer('monthly_fee').notNull(),
  daysPerWeek: integer('days_per_week').notNull(),
  startDate: timestamp('start_date', { withTimezone: true }).notNull(),
  status: contractStatusEnum('status').notNull().default('proposed'),
  endedReason: text('ended_reason'),
  endedBy: uuid('ended_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
}, (t) => [
  check('contracts_monthly_fee_check', sql`${t.monthlyFee} > 0`),
  check('contracts_days_check', sql`${t.daysPerWeek} between 1 and 7`),
]);

export const sessions = appSchema.table('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  applicationId: uuid('application_id').notNull().references(() => applications.id, { onDelete: 'cascade' }),
  contractId: uuid('contract_id').references(() => contracts.id, { onDelete: 'cascade' }),
  kind: sessionKindEnum('kind').notNull(),
  scheduledStart: timestamp('scheduled_start', { withTimezone: true }).notNull(),
  scheduledEnd: timestamp('scheduled_end', { withTimezone: true }).notNull(),
  status: sessionStatusEnum('status').notNull().default('scheduled'),
  // Hashed, never the plaintext code — see issue_session_codes() /
  // verify_session_code() in the 0001 migration.
  checkInCodeHash: text('check_in_code_hash'),
  checkOutCodeHash: text('check_out_code_hash'),
  checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
  checkedOutAt: timestamp('checked_out_at', { withTimezone: true }),
  checkInLocation: geography('check_in_location'),
}, (t) => [
  check('sessions_time_check', sql`${t.scheduledEnd} > ${t.scheduledStart}`),
]);

export const feeLedger = appSchema.table('fee_ledger', {
  id: uuid('id').primaryKey().defaultRandom(),
  contractId: uuid('contract_id').notNull().references(() => contracts.id, { onDelete: 'cascade' }),
  // First day of the month this row covers, e.g. '2026-11-01'.
  periodMonth: timestamp('period_month', { withTimezone: true, mode: 'date' }).notNull(),
  classesHeld: integer('classes_held').notNull().default(0),
  amountDue: integer('amount_due').notNull(),
  tutorMarkedPaidAt: timestamp('tutor_marked_paid_at', { withTimezone: true }),
  familyConfirmedAt: timestamp('family_confirmed_at', { withTimezone: true }),
}, (t) => [
  unique('fee_ledger_contract_period_key').on(t.contractId, t.periodMonth),
  check('fee_ledger_classes_check', sql`${t.classesHeld} >= 0`),
  check('fee_ledger_amount_check', sql`${t.amountDue} >= 0`),
]);

export const reviews = appSchema.table('reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  contractId: uuid('contract_id').notNull().references(() => contracts.id, { onDelete: 'cascade' }),
  reviewerId: uuid('reviewer_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  revieweeId: uuid('reviewee_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  rating: integer('rating').notNull(),
  comment: text('comment'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
}, (t) => [
  unique('reviews_contract_reviewer_key').on(t.contractId, t.reviewerId),
  check('reviews_rating_check', sql`${t.rating} between 1 and 5`),
  check('reviews_not_self_check', sql`${t.reviewerId} <> ${t.revieweeId}`),
]);

export type Contract = typeof contracts.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type FeeLedgerEntry = typeof feeLedger.$inferSelect;
export type Review = typeof reviews.$inferSelect;
