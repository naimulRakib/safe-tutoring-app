/**
 * db/schema/index.ts — single import surface for the ScholarGrid v2
 * schema (Postgres schema "app"). See ScholarGrid v2 plan §3 and
 * db/schema/_shared.ts for why this lives in its own Postgres schema
 * rather than "public".
 */

export * from './_shared';
export * from './reference';
export * from './people';
export * from './marketplace';
export * from './lifecycle';
export * from './safety';
