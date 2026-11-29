-- =============================================================================
-- ScholarGrid — 02_security.sql
-- Signup trigger, row-level security, the three public views, the portal
-- functions, and grants.
--
-- Rules used everywhere in this file:
--   * Identity always comes from auth.uid(), never from a function argument.
--   * Every SECURITY DEFINER function pins search_path = '' and fully
--     qualifies names.
--   * EXECUTE is revoked from PUBLIC before anything is granted (Postgres
--     grants EXECUTE to PUBLIC by default, which includes anon).
--   * Trust fields (role, is_verified, application status) are protected by
--     column-level grants: the column is simply not writable by users.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Signup: every new auth user gets a profile + matching details row.
--    Role comes from signUp({ options: { data: { role: 'tutor' } } });
--    anything else (or nothing) means 'student'. This trigger never raises,
--    so it can never make a signup fail.
-- ---------------------------------------------------------------------------
create function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_role app.user_role := case when new.raw_user_meta_data ->> 'role' = 'tutor'
                               then 'tutor'::app.user_role
                               else 'student'::app.user_role end;
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 80);
begin
  -- A name shorter than the 2-char minimum is stored as NULL, never an error.
  insert into app.profiles (id, role, full_name)
  values (new.id, v_role, case when char_length(v_name) >= 2 then v_name end)
  on conflict (id) do nothing;

  if v_role = 'tutor' then
    insert into app.tutor_details (profile_id) values (new.id) on conflict (profile_id) do nothing;
  else
    insert into app.student_details (profile_id) values (new.id) on conflict (profile_id) do nothing;
  end if;

  return new;
exception when others then
  raise warning 'app.handle_new_user failed for %: %', new.id, sqlerrm;
  return new;
end;
$$;

create trigger app_on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2. Small helpers used by the policies. SECURITY DEFINER so a policy on one
--    table can look at another table without re-entering that table's RLS
--    (which is what causes "infinite recursion detected in policy").
-- ---------------------------------------------------------------------------
create function app.owns_post(p_post_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from app.tuition_posts
                 where id = p_post_id and student_id = auth.uid());
$$;

create function app.applied_to_post(p_post_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from app.applications
                 where post_id = p_post_id and tutor_id = auth.uid());
$$;

create function app.post_is_open(p_post_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from app.tuition_posts
                 where id = p_post_id and status = 'open');
$$;

-- Caller is the tutor or the student of this application.
create function app.is_party(p_application_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from app.applications a
    join app.tuition_posts p on p.id = a.post_id
    where a.id = p_application_id
      and auth.uid() in (a.tutor_id, p.student_id));
$$;

-- Chat is open while the application is pending or accepted.
create function app.can_chat(p_application_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from app.applications a
    join app.tuition_posts p on p.id = a.post_id
    where a.id = p_application_id
      and a.status in ('pending', 'accepted')
      and auth.uid() in (a.tutor_id, p.student_id));
$$;

-- Only the student, and only once the tutor was accepted.
create function app.can_review(p_application_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from app.applications a
    join app.tuition_posts p on p.id = a.post_id
    where a.id = p_application_id
      and a.status = 'accepted'
      and p.student_id = auth.uid());
$$;

-- Caller and `p_other` are the two sides of an accepted application. This is
-- what unlocks each other's phone number and full profile.
create function app.is_connected(p_other uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from app.applications a
    join app.tuition_posts p on p.id = a.post_id
    where a.status = 'accepted'
      and ((a.tutor_id = auth.uid() and p.student_id = p_other)
        or (p.student_id = auth.uid() and a.tutor_id = p_other)));
$$;

-- ---------------------------------------------------------------------------
-- 3. Row-level security
-- ---------------------------------------------------------------------------
alter table app.areas            enable row level security;
alter table app.subjects         enable row level security;
alter table app.profiles         enable row level security;
alter table app.student_details  enable row level security;
alter table app.tutor_details    enable row level security;
alter table app.tutor_subjects   enable row level security;
alter table app.tuition_posts    enable row level security;
alter table app.post_subjects    enable row level security;
alter table app.applications     enable row level security;
alter table app.messages         enable row level security;
alter table app.reviews          enable row level security;

-- Lookup lists and public info: readable by everyone.
create policy "read" on app.areas          for select using (true);
create policy "read" on app.subjects       for select using (true);
create policy "read" on app.tutor_subjects for select using (true);
create policy "read" on app.reviews        for select using (true);

-- Profiles and details: yourself, or the other side of an accepted match.
create policy "read own or connected" on app.profiles for select
  using (id = (select auth.uid()) or app.is_connected(id));
create policy "edit own" on app.profiles for update
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "read own or connected" on app.student_details for select
  using (profile_id = (select auth.uid()) or app.is_connected(profile_id));
create policy "edit own" on app.student_details for update
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));

create policy "read own or connected" on app.tutor_details for select
  using (profile_id = (select auth.uid()) or app.is_connected(profile_id));
create policy "edit own" on app.tutor_details for update
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));

create policy "add own" on app.tutor_subjects for insert
  with check (tutor_id = (select auth.uid()));
create policy "remove own" on app.tutor_subjects for delete
  using (tutor_id = (select auth.uid()));

-- Posts: the student who owns it, or a tutor who applied to it. Browsing open
-- posts goes through the open_posts view instead (no student identity).
create policy "owner or applicant reads" on app.tuition_posts for select
  using (student_id = (select auth.uid()) or app.applied_to_post(id));
create policy "student creates own" on app.tuition_posts for insert
  with check (student_id = (select auth.uid()));
create policy "student edits own" on app.tuition_posts for update
  using (student_id = (select auth.uid())) with check (student_id = (select auth.uid()));
create policy "student deletes own" on app.tuition_posts for delete
  using (student_id = (select auth.uid()));

create policy "visible with post" on app.post_subjects for select
  using (app.owns_post(post_id) or app.applied_to_post(post_id));
create policy "student adds" on app.post_subjects for insert
  with check (app.owns_post(post_id));
create policy "student removes" on app.post_subjects for delete
  using (app.owns_post(post_id));

-- Applications: the tutor who applied, or the student who owns the post.
-- Status changes only through the functions in section 5.
create policy "tutor or post owner reads" on app.applications for select
  using (tutor_id = (select auth.uid()) or app.owns_post(post_id));
create policy "tutor applies to open post" on app.applications for insert
  with check (tutor_id = (select auth.uid()) and app.post_is_open(post_id));

-- Messages: only the two people in the application.
create policy "parties read" on app.messages for select
  using (app.is_party(application_id));
create policy "parties send" on app.messages for insert
  with check (sender_id = (select auth.uid()) and app.can_chat(application_id));

-- Reviews: the student, once the tutor was accepted. One per application
-- (UNIQUE in 01_schema.sql). No edits or deletes.
create policy "student reviews accepted tutor" on app.reviews for insert
  with check (app.can_review(application_id));

-- ---------------------------------------------------------------------------
-- 4. Views for browsing. They run with the owner's rights, which is how they
--    can show a safe slice of tables that RLS otherwise keeps private.
--    No phone numbers, no student identity.
-- ---------------------------------------------------------------------------
create view app.public_tutors as
select
  t.profile_id                                      as tutor_id,
  p.full_name,
  p.gender,
  p.avatar_url,
  p.area_id,
  a.name_en                                         as area_name,
  t.institution,
  t.bio,
  t.experience_years,
  t.rate_min,
  t.rate_max,
  t.is_verified,
  t.is_available,
  coalesce((select array_agg(ts.subject_id order by ts.subject_id)
            from app.tutor_subjects ts where ts.tutor_id = t.profile_id), '{}') as subject_ids,
  coalesce((select array_agg(s.name_en order by s.name_en)
            from app.tutor_subjects ts join app.subjects s on s.id = ts.subject_id
            where ts.tutor_id = t.profile_id), '{}')                            as subject_names,
  (select round(avg(r.rating), 1)
     from app.reviews r join app.applications ap on ap.id = r.application_id
    where ap.tutor_id = t.profile_id)                                          as avg_rating,
  (select count(*)::int
     from app.reviews r join app.applications ap on ap.id = r.application_id
    where ap.tutor_id = t.profile_id)                                          as review_count
from app.tutor_details t
join app.profiles p on p.id = t.profile_id
left join app.areas a on a.id = p.area_id
where p.full_name is not null;  -- hide tutors who haven't filled in their profile yet
-- (is_available is a column, not a filter: a student still needs to see who
--  applied to them even if that tutor has since paused new requests)

create view app.open_posts as
select
  tp.id                                             as post_id,
  tp.title,
  tp.area_id,
  a.name_en                                         as area_name,
  tp.class_level,
  tp.days_per_week,
  tp.budget_min,
  tp.budget_max,
  tp.tutor_gender,
  tp.details,
  tp.created_at,
  coalesce((select array_agg(ps.subject_id order by ps.subject_id)
            from app.post_subjects ps where ps.post_id = tp.id), '{}') as subject_ids,
  coalesce((select array_agg(s.name_en order by s.name_en)
            from app.post_subjects ps join app.subjects s on s.id = ps.subject_id
            where ps.post_id = tp.id), '{}')                           as subject_names,
  (select count(*)::int from app.applications ap where ap.post_id = tp.id) as application_count
from app.tuition_posts tp
join app.areas a on a.id = tp.area_id
where tp.status = 'open';

create view app.public_reviews as
select
  ap.tutor_id,
  r.rating,
  r.comment,
  r.created_at
from app.reviews r
join app.applications ap on ap.id = r.application_id;

-- ---------------------------------------------------------------------------
-- 5. Portal functions
-- ---------------------------------------------------------------------------

-- Student accepts one tutor: that application becomes 'accepted', every other
-- pending one on the post becomes 'rejected', and the post closes. All in one
-- step, with the post row locked so two accepts can't race.
create function app.accept_application(p_application_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_post_id    uuid;
  v_app_status app.application_status;
  v_student_id uuid;
  v_post_status app.post_status;
begin
  select post_id, status into v_post_id, v_app_status
  from app.applications where id = p_application_id;
  if v_post_id is null then
    raise exception 'Application not found.';
  end if;

  select student_id, status into v_student_id, v_post_status
  from app.tuition_posts where id = v_post_id for update;

  if v_student_id is distinct from auth.uid() then
    raise exception 'Only the student who made this post can accept a tutor.';
  end if;
  if v_post_status <> 'open' then
    raise exception 'This post is already closed.';
  end if;
  if v_app_status <> 'pending' then
    raise exception 'Only a pending application can be accepted.';
  end if;

  update app.applications set status = 'accepted' where id = p_application_id;
  update app.applications set status = 'rejected'
   where post_id = v_post_id and id <> p_application_id and status = 'pending';
  update app.tuition_posts set status = 'closed' where id = v_post_id;
end;
$$;

-- Student closes their own request (e.g. found a tutor elsewhere). Anyone
-- still waiting is marked 'rejected' in the same step, so no tutor is left
-- looking at a "Waiting" application on a request that no longer exists.
create function app.close_post(p_post_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update app.tuition_posts set status = 'closed'
   where id = p_post_id and student_id = auth.uid() and status = 'open';
  if not found then
    raise exception 'You can only close your own open request.';
  end if;
  update app.applications set status = 'rejected'
   where post_id = p_post_id and status = 'pending';
end;
$$;

create function app.reject_application(p_application_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update app.applications a set status = 'rejected'
    from app.tuition_posts p
   where a.id = p_application_id
     and p.id = a.post_id
     and p.student_id = auth.uid()
     and a.status = 'pending';
  if not found then
    raise exception 'You can only reject a pending application on your own post.';
  end if;
end;
$$;

create function app.withdraw_application(p_application_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update app.applications set status = 'withdrawn'
   where id = p_application_id
     and tutor_id = auth.uid()
     and status = 'pending';
  if not found then
    raise exception 'You can only withdraw your own pending application.';
  end if;
end;
$$;

-- Tutor home feed: open posts that need a subject the tutor teaches (all open
-- posts if they haven't picked subjects yet), that accept the tutor's gender,
-- and that they haven't applied to. Same-area posts first, then newest.
create function app.matching_posts_for_me() returns setof app.open_posts
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me       uuid := auth.uid();
  v_area     smallint;
  v_gender   app.gender;
  v_subjects smallint[];
begin
  if not exists (select 1 from app.tutor_details where profile_id = v_me) then
    raise exception 'Only tutors can see matching posts.';
  end if;

  select area_id, gender into v_area, v_gender from app.profiles where id = v_me;
  select array_agg(subject_id) into v_subjects from app.tutor_subjects where tutor_id = v_me;

  return query
  select op.* from app.open_posts op
  where (v_subjects is null or op.subject_ids && v_subjects)
    and (op.tutor_gender is null or op.tutor_gender = v_gender)
    and not exists (select 1 from app.applications ap
                    where ap.post_id = op.post_id and ap.tutor_id = v_me)
  order by (op.area_id = v_area) desc nulls last, op.created_at desc
  limit 50;
end;
$$;

-- Student side: available tutors who teach one of the post's subjects and fit
-- its gender preference. Same area first, then verified, then best rated.
create function app.matching_tutors_for_post(p_post_id uuid) returns setof app.public_tutors
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_area     smallint;
  v_gender   app.gender;
  v_subjects smallint[];
begin
  select area_id, tutor_gender into v_area, v_gender
  from app.tuition_posts where id = p_post_id and student_id = auth.uid();
  if v_area is null then
    raise exception 'Post not found.';
  end if;

  select array_agg(subject_id) into v_subjects from app.post_subjects where post_id = p_post_id;

  return query
  select pt.* from app.public_tutors pt
  where pt.is_available
    and (v_subjects is null or pt.subject_ids && v_subjects)
    and (v_gender is null or pt.gender = v_gender)
  order by (pt.area_id = v_area) desc nulls last,
           pt.is_verified desc,
           pt.avg_rating desc nulls last,
           pt.review_count desc
  limit 50;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Grants. Start from nothing, then open exactly what each role needs.
-- ---------------------------------------------------------------------------
revoke all on all tables    in schema app from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;

grant usage on schema app to anon, authenticated, service_role;
grant all on all tables    in schema app to service_role;
grant all on all sequences in schema app to service_role;
grant execute on all functions in schema app to service_role;

-- Everyone (logged in or not)
grant select on app.areas, app.subjects, app.tutor_subjects, app.reviews,
                app.public_tutors, app.public_reviews
  to anon, authenticated;

-- Logged-in users (RLS narrows every row)
grant select on app.profiles, app.student_details, app.tutor_details,
                app.tuition_posts, app.post_subjects, app.applications,
                app.messages, app.open_posts
  to authenticated;

grant update (full_name, phone, gender, area_id, avatar_url) on app.profiles to authenticated;
grant update (class_level, curriculum, institution)          on app.student_details to authenticated;
grant update (institution, bio, experience_years, rate_min, rate_max, is_available)
                                                             on app.tutor_details to authenticated;
-- not granted: profiles.role, tutor_details.is_verified

grant insert, delete on app.tutor_subjects to authenticated;
grant insert (student_id, title, area_id, class_level, days_per_week, budget_min, budget_max, tutor_gender, details)
  on app.tuition_posts to authenticated;
grant update (title, area_id, class_level, days_per_week, budget_min, budget_max, tutor_gender, details)
  on app.tuition_posts to authenticated;  -- status changes only via close_post / accept_application
grant delete on app.tuition_posts to authenticated;
grant insert, delete on app.post_subjects to authenticated;
grant insert (post_id, tutor_id, message) on app.applications to authenticated;  -- status stays 'pending'
grant insert (application_id, sender_id, body) on app.messages to authenticated;
grant insert (application_id, rating, comment) on app.reviews to authenticated;

-- Functions: policy helpers + portal actions, logged-in users only.
grant execute on function
  app.owns_post(uuid), app.applied_to_post(uuid), app.post_is_open(uuid),
  app.is_party(uuid), app.can_chat(uuid), app.can_review(uuid), app.is_connected(uuid),
  app.accept_application(uuid), app.reject_application(uuid), app.withdraw_application(uuid),
  app.close_post(uuid),
  app.matching_posts_for_me(), app.matching_tutors_for_post(uuid)
  to authenticated;
