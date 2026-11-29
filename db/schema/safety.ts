/**
 * db/schema/safety.ts — SOS, guardian live-share, reports,
 * notifications/push, and the admin audit log.
 */

import { sql } from 'drizzle-orm';
import { uuid, text, timestamp, jsonb, check } from 'drizzle-orm/pg-core';
import { appSchema, geography, now, alertStatusEnum, reportReasonEnum, reportStatusEnum, notificationKindEnum } from './_shared';
import { sessions } from './lifecycle';
import { profiles } from './people';

export const safetyAlerts = appSchema.table('safety_alerts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  sessionId: uuid('session_id').references(() => sessions.id, { onDelete: 'set null' }),
  status: alertStatusEnum('status').notNull().default('active'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().default(now),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedBy: uuid('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
});

export const safetyPings = appSchema.table('safety_pings', {
  id: uuid('id').primaryKey().defaultRandom(),
  alertId: uuid('alert_id').notNull().references(() => safetyAlerts.id, { onDelete: 'cascade' }),
  location: geography('location').notNull(),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().default(now),
});

/** Guardian/family live-share: a time-limited, token-gated read view of a session's status — no login required at that URL (app/s/[token]). */
export const shareLinks = appSchema.table('share_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
});

export const reports = appSchema.table('reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  reporterId: uuid('reporter_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  reportedId: uuid('reported_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  contextType: text('context_type').notNull(), // 'application' | 'session' | 'contract' | 'message'
  contextId: uuid('context_id').notNull(),
  reason: reportReasonEnum('reason').notNull(),
  details: text('details'),
  status: reportStatusEnum('status').notNull().default('open'),
  handledBy: uuid('handled_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
}, (t) => [
  check('reports_not_self_check', sql`${t.reporterId} <> ${t.reportedId}`),
]);

export const notifications = appSchema.table('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  kind: notificationKindEnum('kind').notNull(),
  payload: jsonb('payload').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
  readAt: timestamp('read_at', { withTimezone: true }),
});

export const pushSubscriptions = appSchema.table('push_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dhKey: text('p256dh_key').notNull(),
  authKey: text('auth_key').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(now),
});

export const auditLog = appSchema.table('audit_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: uuid('entity_id'),
  at: timestamp('at', { withTimezone: true }).notNull().default(now),
});

export type SafetyAlert = typeof safetyAlerts.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
