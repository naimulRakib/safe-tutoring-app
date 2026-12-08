-- =============================================================================
-- ScholarGrid — 01_schema.sql
-- Two portals only: STUDENT and TUTOR.
--   Student posts a tuition need -> Tutor applies -> Student accepts one
--   -> they chat -> Student reviews the tutor.
--
-- Run through db/scripts/apply.ts (all three files in ONE transaction).
-- apply.ts refuses to run if the app schema already holds real users, because
-- the first statement below rebuilds the schema from scratch.
-- =============================================================================

-- Extensions the schema needs. Already on in the hosted project; listed so a
-- brand-new database (CI, staging) builds too. No-ops when present.
create extension if not exists postgis  with schema public;
create extension if not exists pgcrypto with schema extensions;

drop schema if exists app cascade;
drop schema if exists drizzle cascade;  -- leftover bookkeeping from the old drizzle-kit setup
create schema app;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type app.user_role          as enum ('student', 'tutor');
create type app.gender             as enum ('male', 'female');
create type app.class_level        as enum ('primary', 'jsc', 'ssc', 'hsc', 'o_level', 'a_level', 'admission', 'university');
create type app.curriculum         as enum ('bangla_medium', 'english_version', 'english_medium', 'madrasah');
create type app.post_status        as enum ('open', 'closed');
create type app.application_status as enum ('pending', 'accepted', 'rejected', 'withdrawn');

-- ---------------------------------------------------------------------------
-- Lookup lists
-- ---------------------------------------------------------------------------
create table app.areas (
  id       smallint generated always as identity primary key,
  name_en  text not null unique,
  name_bn  text
);

create table app.subjects (
  id       smallint generated always as identity primary key,
  name_en  text not null unique,
  name_bn  text
);

-- ---------------------------------------------------------------------------
-- People
-- profiles.(id, role) is UNIQUE so the details tables can point at it with a
-- composite foreign key: a tutor_details row can ONLY exist for a 'tutor'
-- profile, a student_details row ONLY for a 'student'. The same FK also makes
-- a role change impossible once the details row exists.
-- ---------------------------------------------------------------------------
create table app.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        app.user_role not null,
  full_name   text check (char_length(full_name) between 2 and 80),
  phone       text unique check (phone ~ '^\+?[0-9]{10,15}$'),
  gender      app.gender,
  area_id     smallint references app.areas (id) on delete set null,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  unique (id, role)
);

create table app.student_details (
  profile_id   uuid primary key,
  role         app.user_role not null default 'student' check (role = 'student'),
  class_level  app.class_level,
  curriculum   app.curriculum,
  institution  text check (char_length(institution) <= 120),
  foreign key (profile_id, role) references app.profiles (id, role) on delete cascade
);

create table app.tutor_details (
  profile_id        uuid primary key,
  role              app.user_role not null default 'tutor' check (role = 'tutor'),
  institution       text check (char_length(institution) <= 120),
  bio               text check (char_length(bio) <= 1000),
  experience_years  smallint check (experience_years between 0 and 60),
  rate_min          integer check (rate_min >= 0),
  rate_max          integer check (rate_max >= 0),
  is_verified       boolean not null default false,  -- never writable by the tutor (see grants)
  is_available      boolean not null default true,
  check (rate_min is null or rate_max is null or rate_min <= rate_max),
  foreign key (profile_id, role) references app.profiles (id, role) on delete cascade
);

create table app.tutor_subjects (
  tutor_id    uuid     not null references app.tutor_details (profile_id) on delete cascade,
  subject_id  smallint not null references app.subjects (id) on delete cascade,
  primary key (tutor_id, subject_id)
);

-- ---------------------------------------------------------------------------
-- Tuition posts (student side). student_id points at student_details, so only
-- a student can ever own a post.
-- ---------------------------------------------------------------------------
create table app.tuition_posts (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references app.student_details (profile_id) on delete cascade,
  title          text not null check (char_length(title) between 3 and 120),
  area_id        smallint not null references app.areas (id),
  class_level    app.class_level not null,
  days_per_week  smallint not null check (days_per_week between 1 and 7),
  budget_min     integer check (budget_min >= 0),
  budget_max     integer check (budget_max >= 0),
  tutor_gender   app.gender,  -- NULL = any
  details        text check (char_length(details) <= 2000),
  status         app.post_status not null default 'open',
  created_at     timestamptz not null default now(),
  check (budget_min is null or budget_max is null or budget_min <= budget_max)
);

create table app.post_subjects (
  post_id     uuid     not null references app.tuition_posts (id) on delete cascade,
  subject_id  smallint not null references app.subjects (id) on delete cascade,
  primary key (post_id, subject_id)
);

-- ---------------------------------------------------------------------------
-- Applications (tutor side). tutor_id points at tutor_details, so only a
-- tutor can ever apply. One application per tutor per post, and at most one
-- accepted application per post.
-- ---------------------------------------------------------------------------
create table app.applications (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references app.tuition_posts (id) on delete cascade,
  tutor_id    uuid not null references app.tutor_details (profile_id) on delete cascade,
  message     text check (char_length(message) <= 1000),
  status      app.application_status not null default 'pending',
  created_at  timestamptz not null default now(),
  unique (post_id, tutor_id)
);

create unique index applications_one_accepted_per_post
  on app.applications (post_id) where status = 'accepted';

-- ---------------------------------------------------------------------------
-- Chat and reviews. Both hang off an application, so the two people involved
-- are always known from the application itself (no copied ids to drift).
-- ---------------------------------------------------------------------------
create table app.messages (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references app.applications (id) on delete cascade,
  sender_id       uuid not null references app.profiles (id) on delete cascade,
  body            text not null check (char_length(body) between 1 and 2000),
  created_at      timestamptz not null default now()
);

create table app.reviews (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null unique references app.applications (id) on delete cascade,
  rating          smallint not null check (rating between 1 and 5),
  comment         text check (char_length(comment) <= 1000),
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes for the queries the two portals actually run
-- ---------------------------------------------------------------------------
create index tuition_posts_open_idx      on app.tuition_posts (area_id, created_at desc) where status = 'open';
create index tuition_posts_student_idx   on app.tuition_posts (student_id);
create index post_subjects_subject_idx   on app.post_subjects (subject_id);
create index tutor_subjects_subject_idx  on app.tutor_subjects (subject_id);
create index applications_tutor_idx      on app.applications (tutor_id);
create index messages_application_idx    on app.messages (application_id, created_at);
create index profiles_area_idx           on app.profiles (area_id);

-- ---------------------------------------------------------------------------
-- Which migrations (db/sql/migrations/*.sql) have been applied to this database.
-- ---------------------------------------------------------------------------
create table app.schema_migrations (
  name        text primary key,
  sha256      text not null,
  applied_at  timestamptz not null default now()
);
