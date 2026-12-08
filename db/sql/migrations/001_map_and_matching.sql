-- =============================================================================
-- 001_map_and_matching.sql
-- The map, match scores, and two-way contact (a student can invite a tutor,
-- not only the other way round).
--
-- PRIVACY MODEL for exact locations (the old app leaked these to anyone):
--   * A location is saved ONLY when the user chooses "Share my location on the
--     map" (app.set_my_location), and can be removed again (app.hide_my_location).
--   * The location columns cannot be read directly by anyone (column grants
--     below); they are only returned by app.map_for_me(), to signed-in users.
--   * A tutor appears at their exact spot only if they opted in; otherwise at
--     the centre of their area. A request appears at its area's centre unless
--     the student chose to attach the exact tutoring place.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Who started an application: the tutor applied, or the student invited.
-- ---------------------------------------------------------------------------
create type app.initiator as enum ('tutor', 'student');
alter table app.applications add column initiated_by app.initiator not null default 'tutor';

-- ---------------------------------------------------------------------------
-- 2. Area centres (from the original app's ZONE_CENTROIDS).
--    Burichang is in Cumilla, not Dhaka city; it keeps its true position.
-- ---------------------------------------------------------------------------
alter table app.areas add column lat double precision, add column lng double precision;

update app.areas a set lat = v.lat, lng = v.lng
from (values
  ('Adabor', 23.7643, 90.3478),
  ('Azimpur', 23.7268, 90.3868),
  ('Badda', 23.7753, 90.4316),
  ('Banani', 23.7937, 90.4049),
  ('Banasree', 23.7604, 90.4380),
  ('Bangshal', 23.7250, 90.4058),
  ('Baridhara', 23.8051, 90.4241),
  ('Basabo', 23.7362, 90.4364),
  ('Bashundhara', 23.8202, 90.4225),
  ('Burichang', 23.5121, 91.0024),
  ('Cantonment', 23.8228, 90.3985),
  ('Chawkbazar', 23.7200, 90.4048),
  ('Dakshinkhan', 23.8638, 90.4213),
  ('Dhanmondi', 23.7461, 90.3742),
  ('Farmgate', 23.7589, 90.3901),
  ('Gulshan 1', 23.7815, 90.4144),
  ('Gulshan 2', 23.7933, 90.4152),
  ('Hazaribagh', 23.7313, 90.3706),
  ('Jatrabari', 23.7033, 90.4404),
  ('Kafrul', 23.7940, 90.3912),
  ('Kamrangirchar', 23.7081, 90.3854),
  ('Khilgaon', 23.7557, 90.4298),
  ('Khilkhet', 23.8281, 90.4302),
  ('Kotwali', 23.7233, 90.4083),
  ('Lalbagh', 23.7196, 90.3933),
  ('Mirpur 1', 23.8025, 90.3586),
  ('Mirpur 10', 23.8081, 90.3699),
  ('Mirpur 11', 23.8165, 90.3643),
  ('Mirpur 12', 23.8222, 90.3718),
  ('Mirpur 14', 23.8346, 90.3641),
  ('Mohakhali', 23.7810, 90.3995),
  ('Mohammadpur', 23.7587, 90.3618),
  ('Motijheel', 23.7341, 90.4186),
  ('New Market', 23.7390, 90.3823),
  ('Pallabi', 23.8256, 90.3650),
  ('Paltan', 23.7332, 90.4155),
  ('Ramna', 23.7389, 90.3905),
  ('Rampura', 23.7657, 90.4319),
  ('Sabujbagh', 23.7398, 90.4392),
  ('Shahbagh', 23.7394, 90.3951),
  ('Sher-e-Bangla Nagar', 23.7739, 90.3688),
  ('Shyampur', 23.6959, 90.4302),
  ('Sutrapur', 23.7190, 90.4136),
  ('Tejgaon', 23.7680, 90.3913),
  ('Uttara', 23.8759, 90.3795),
  ('Uttar Khan', 23.8882, 90.4049),
  ('Vatara', 23.8023, 90.4320),
  ('Wari', 23.7268, 90.4194)
) as v(name_en, lat, lng)
where a.name_en = v.name_en;

alter table app.areas
  alter column lat set not null,
  alter column lng set not null,
  add constraint areas_in_bangladesh check (lat between 20.5 and 26.7 and lng between 88.0 and 92.7);

-- ---------------------------------------------------------------------------
-- 3. Location columns. show_on_map is the consent switch.
-- ---------------------------------------------------------------------------
alter table app.profiles
  add column location geography(Point, 4326),
  add column show_on_map boolean not null default false,
  add column location_updated_at timestamptz,
  add constraint profiles_location_needs_consent check (location is null or show_on_map);

alter table app.tuition_posts add column location geography(Point, 4326);

create index profiles_location_gix on app.profiles using gist (location) where location is not null;
create index tuition_posts_location_gix on app.tuition_posts using gist (location) where location is not null;

-- Nobody can SELECT the location columns directly, not even their owner: the
-- only way out is through the functions below. (Grant column by column, so a
-- column added later is private until someone deliberately grants it.)
revoke select on app.profiles from authenticated;
grant select (id, role, full_name, phone, gender, area_id, avatar_url, created_at, show_on_map, location_updated_at)
  on app.profiles to authenticated;

revoke select on app.tuition_posts from authenticated;
grant select (id, student_id, title, area_id, class_level, days_per_week, budget_min, budget_max,
              tutor_gender, details, status, created_at)
  on app.tuition_posts to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Small pure helpers (used inside the functions below; not exposed).
-- ---------------------------------------------------------------------------
create function app.pt(p_lat double precision, p_lng double precision) returns public.geography
language sql immutable set search_path = ''
as $$ select public.st_setsrid(public.st_makepoint(p_lng, p_lat), 4326)::public.geography $$;

-- Do two money ranges overlap? NULL when neither side said anything (unknown).
create function app.budget_fit(a_min integer, a_max integer, b_min integer, b_max integer) returns numeric
language sql immutable set search_path = ''
as $$
  select case
    when a_min is null and a_max is null then null
    when b_min is null and b_max is null then null
    when coalesce(a_min, 0) <= coalesce(b_max, 2147483647) and coalesce(b_min, 0) <= coalesce(a_max, 2147483647) then 1
    else 0
  end::numeric
$$;

-- The match score, 0-100. Weights: subjects 35, distance 25, budget 20,
-- verified 10, rating 10. A part that does not apply (pass NULL) is left out
-- and the rest is rescaled, so a tutor looking at a request (who has no
-- "rating" for a request) can still reach 100.
create function app.match_score(
  p_subject_fit numeric,            -- 0..1: share of the needed subjects covered
  p_distance_km double precision,   -- NULL = unknown (counts as half)
  p_budget_fit numeric,             -- 1 fits, 0 doesn't, NULL unknown (counts as half)
  p_verified boolean,               -- NULL = not applicable
  p_avg_rating numeric,
  p_review_count integer            -- NULL = not applicable; 0 = no reviews yet (counts as half)
) returns integer
language sql immutable set search_path = ''
as $$
  select least(100, greatest(0, round(100 * (
      35 * coalesce(p_subject_fit, 0)
    + 25 * case when p_distance_km is null then 0.5 else greatest(0, 1 - p_distance_km / 15.0) end
    + 20 * coalesce(p_budget_fit, 0.5)
    + case when p_verified is null then 0 else 10 * p_verified::int end
    + case when p_review_count is null then 0
           when p_review_count = 0 then 5
           else 10 * coalesce(p_avg_rating, 0) / 5.0 end
  ) / (
      35 + 25 + 20
    + case when p_verified is null then 0 else 10 end
    + case when p_review_count is null then 0 else 10 end
  ))))::integer
$$;

-- The plain-words reasons shown next to a score.
create function app.match_reasons(
  p_subject_fit numeric, p_distance_km double precision, p_exact boolean, p_budget_fit numeric,
  p_verified boolean, p_avg_rating numeric, p_review_count integer
) returns text[]
language sql immutable set search_path = ''
as $$
  select array_remove(array[
    case when p_subject_fit >= 1 then 'All subjects match'
         when p_subject_fit > 0 then 'Some subjects match' end,
    case when p_distance_km is not null
         then format('%s km away%s', round(p_distance_km::numeric, 1), case when p_exact then '' else ' (by area)' end) end,
    case when p_budget_fit = 1 then 'Fee and budget fit' end,
    case when p_verified then 'Verified' end,
    case when coalesce(p_review_count, 0) > 0
         then format('Rated %s (%s review%s)', p_avg_rating, p_review_count, case when p_review_count > 1 then 's' else '' end) end
  ], null)
$$;

-- ---------------------------------------------------------------------------
-- 5. Sharing a location (always only the caller's OWN row).
-- ---------------------------------------------------------------------------
create function app.set_my_location(p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if p_lat is null or p_lng is null or p_lat not between 20.5 and 26.7 or p_lng not between 88.0 and 92.7 then
    raise exception 'That location is outside Bangladesh.';
  end if;
  update app.profiles
     set location = app.pt(p_lat, p_lng), show_on_map = true, location_updated_at = now()
   where id = auth.uid();
end;
$$;

create function app.hide_my_location() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  update app.profiles set location = null, show_on_map = false, location_updated_at = null where id = auth.uid();
end;
$$;

-- A student may attach the exact tutoring place to their own request (or clear it).
create function app.set_post_location(p_post_id uuid, p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_lat is not null and (p_lng is null or p_lat not between 20.5 and 26.7 or p_lng not between 88.0 and 92.7) then
    raise exception 'That location is outside Bangladesh.';
  end if;
  update app.tuition_posts
     set location = case when p_lat is null then null else app.pt(p_lat, p_lng) end
   where id = p_post_id and student_id = auth.uid();
  if not found then raise exception 'You can only set the location of your own request.'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. The map. ONE function for both roles:
--      student -> available tutors (scored against one of their requests)
--      tutor   -> open requests that fit them
--    Coordinates are exact only when the owner opted in (pin_exact = true);
--    otherwise the centre of their area. Nothing else can read the locations.
-- ---------------------------------------------------------------------------
create function app.map_for_me(
  p_lat double precision default null,       -- where the map is centred (optional)
  p_lng double precision default null,
  p_radius_km double precision default null, -- NULL = no distance limit
  p_subject_id smallint default null,
  p_post_id uuid default null                -- student: score tutors against THIS request
) returns table (
  pin_kind text, pin_id uuid, pin_title text, pin_subtitle text,
  pin_lat double precision, pin_lng double precision, pin_exact boolean,
  distance_km double precision, score integer, reasons text[],
  is_verified boolean, avg_rating numeric, review_count integer,
  range_min integer, range_max integer, subject_names text[], area_name text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me          uuid := auth.uid();
  v_role        app.user_role;
  v_gender      app.gender;
  v_origin      public.geography;
  v_post_id     uuid;
  v_post_min    integer;
  v_post_max    integer;
  v_post_subj   smallint[];
  v_my_subj     smallint[];
  v_rate_min    integer;
  v_rate_max    integer;
begin
  if v_me is null then raise exception 'Please sign in first.'; end if;

  -- Where "I" am: the centre the caller gave, else my shared location, else my area's centre.
  select p.role, p.gender,
         coalesce(case when p.show_on_map then p.location end,
                  (select app.pt(a.lat, a.lng) from app.areas a where a.id = p.area_id))
    into v_role, v_gender, v_origin
    from app.profiles p where p.id = v_me;
  if v_role is null then raise exception 'No profile found for this account.'; end if;
  if p_lat is not null and p_lng is not null then v_origin := app.pt(p_lat, p_lng); end if;

  if v_role = 'student' then
    if p_post_id is not null then
      select tp.id, tp.budget_min, tp.budget_max into v_post_id, v_post_min, v_post_max
        from app.tuition_posts tp where tp.id = p_post_id and tp.student_id = v_me;
      if v_post_id is null then raise exception 'Request not found.'; end if;
    else
      select tp.id, tp.budget_min, tp.budget_max into v_post_id, v_post_min, v_post_max
        from app.tuition_posts tp where tp.student_id = v_me and tp.status = 'open'
        order by tp.created_at desc limit 1;
    end if;
    select array_agg(ps.subject_id) into v_post_subj from app.post_subjects ps where ps.post_id = v_post_id;

    return query
    with cand as (
      select pt.tutor_id, pt.full_name, pt.institution, pt.is_verified, pt.avg_rating, pt.review_count,
             pt.rate_min, pt.rate_max, pt.subject_ids, pt.subject_names, pt.area_name,
             (pr.show_on_map and pr.location is not null) as ex,
             case when pr.show_on_map and pr.location is not null then public.st_y(pr.location::public.geometry) else a.lat end as la,
             case when pr.show_on_map and pr.location is not null then public.st_x(pr.location::public.geometry) else a.lng end as ln
        from app.public_tutors pt
        join app.profiles pr on pr.id = pt.tutor_id
        left join app.areas a on a.id = pr.area_id
       where pt.is_available
         and (p_subject_id is null or p_subject_id = any (pt.subject_ids))
    ), scored as (
      select c.*,
             case when v_origin is null then null
                  else public.st_distance(v_origin, app.pt(c.la, c.ln)) / 1000.0 end as dist,
             (select count(*) from unnest(c.subject_ids) s where s = any (v_post_subj))::numeric
               / nullif(cardinality(v_post_subj), 0) as fit
        from cand c
       where c.la is not null and c.ln is not null
    )
    select 'tutor'::text, s.tutor_id, s.full_name, coalesce(s.institution, s.area_name), s.la, s.ln, s.ex,
           s.dist,
           app.match_score(coalesce(s.fit, case when p_subject_id is not null then 1 else 0.5 end), s.dist,
                           app.budget_fit(v_post_min, v_post_max, s.rate_min, s.rate_max),
                           s.is_verified, s.avg_rating, s.review_count),
           app.match_reasons(coalesce(s.fit, case when p_subject_id is not null then 1 else 0.5 end), s.dist, s.ex,
                             app.budget_fit(v_post_min, v_post_max, s.rate_min, s.rate_max),
                             s.is_verified, s.avg_rating, s.review_count),
           s.is_verified, s.avg_rating, s.review_count, s.rate_min, s.rate_max, s.subject_names, s.area_name
      from scored s
     where p_radius_km is null or s.dist is null or s.dist <= p_radius_km
     order by 9 desc, 8 asc nulls last
     limit 200;

  else  -- tutor: open requests that fit
    select array_agg(ts.subject_id) into v_my_subj from app.tutor_subjects ts where ts.tutor_id = v_me;
    select td.rate_min, td.rate_max into v_rate_min, v_rate_max from app.tutor_details td where td.profile_id = v_me;

    return query
    with cand as (
      select op.post_id, op.title, op.area_name as aname, op.budget_min, op.budget_max, op.subject_ids, op.subject_names,
             (tp.location is not null) as ex,
             case when tp.location is not null then public.st_y(tp.location::public.geometry) else a.lat end as la,
             case when tp.location is not null then public.st_x(tp.location::public.geometry) else a.lng end as ln
        from app.open_posts op
        join app.tuition_posts tp on tp.id = op.post_id
        join app.areas a on a.id = tp.area_id
       where (op.tutor_gender is null or op.tutor_gender = v_gender)
         and (p_subject_id is null or p_subject_id = any (op.subject_ids))
         and not exists (select 1 from app.applications ap where ap.post_id = op.post_id and ap.tutor_id = v_me)
    ), scored as (
      select c.*,
             case when v_origin is null then null
                  else public.st_distance(v_origin, app.pt(c.la, c.ln)) / 1000.0 end as dist,
             case when v_my_subj is null then 0.5
                  else (select count(*) from unnest(c.subject_ids) s where s = any (v_my_subj))::numeric
                       / nullif(cardinality(c.subject_ids), 0) end as fit
        from cand c
    )
    select 'request'::text, s.post_id, s.title, s.aname, s.la, s.ln, s.ex,
           s.dist,
           app.match_score(s.fit, s.dist, app.budget_fit(s.budget_min, s.budget_max, v_rate_min, v_rate_max), null, null, null),
           app.match_reasons(s.fit, s.dist, s.ex, app.budget_fit(s.budget_min, s.budget_max, v_rate_min, v_rate_max), null, null, null),
           false, null::numeric, 0, s.budget_min, s.budget_max, s.subject_names, s.aname
      from scored s
     where p_radius_km is null or s.dist is null or s.dist <= p_radius_km
     order by 9 desc, 8 asc nulls last
     limit 200;
  end if;
end;
$$;

-- The two older list functions are replaced by map_for_me (same result, plus scores).
drop function app.matching_posts_for_me();
drop function app.matching_tutors_for_post(uuid);

-- ---------------------------------------------------------------------------
-- 7. Two-way contact. A student can invite a tutor to one of their requests.
--    Whoever did NOT start it decides: tutor applied -> student accepts;
--    student invited -> the tutor accepts. The one who started can withdraw.
-- ---------------------------------------------------------------------------
create function app.invite_tutor(p_post_id uuid, p_tutor_id uuid, p_message text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_message text := btrim(coalesce(p_message, ''));
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if char_length(v_message) not between 1 and 1000 then
    raise exception 'Please write a short message (up to 1000 characters).';
  end if;
  if not exists (select 1 from app.tuition_posts where id = p_post_id and student_id = auth.uid() and status = 'open') then
    raise exception 'You can only invite a tutor to one of your own open requests.';
  end if;
  if not exists (select 1 from app.tutor_details td join app.profiles p on p.id = td.profile_id
                  where td.profile_id = p_tutor_id and td.is_available and p.full_name is not null) then
    raise exception 'That tutor is not taking new students right now.';
  end if;
  if exists (select 1 from app.applications where post_id = p_post_id and tutor_id = p_tutor_id) then
    raise exception 'This tutor has already been invited to this request, or has applied to it.';
  end if;

  insert into app.applications (post_id, tutor_id, message, initiated_by)
  values (p_post_id, p_tutor_id, v_message, 'student') returning id into v_id;
  insert into app.messages (application_id, sender_id, body) values (v_id, auth.uid(), v_message);
  return v_id;
end;
$$;

create or replace function app.accept_application(p_application_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_post_id uuid; v_tutor_id uuid; v_initiated app.initiator; v_app_status app.application_status;
  v_student_id uuid; v_post_status app.post_status;
begin
  select post_id, tutor_id, initiated_by, status into v_post_id, v_tutor_id, v_initiated, v_app_status
    from app.applications where id = p_application_id;
  if v_post_id is null then raise exception 'Application not found.'; end if;

  select student_id, status into v_student_id, v_post_status
    from app.tuition_posts where id = v_post_id for update;

  -- Whoever did not start it answers it.
  if v_initiated = 'tutor' and v_student_id is distinct from auth.uid() then
    raise exception 'Only the student who made this request can accept a tutor.';
  end if;
  if v_initiated = 'student' and v_tutor_id is distinct from auth.uid() then
    raise exception 'Only the invited tutor can accept this invitation.';
  end if;
  if v_post_status <> 'open' then raise exception 'This request is already closed.'; end if;
  if v_app_status <> 'pending' then raise exception 'Only a pending application can be accepted.'; end if;

  update app.applications set status = 'accepted' where id = p_application_id;
  update app.applications set status = 'rejected'
   where post_id = v_post_id and id <> p_application_id and status = 'pending';
  update app.tuition_posts set status = 'closed' where id = v_post_id;
end;
$$;

create or replace function app.reject_application(p_application_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update app.applications a set status = 'rejected'
    from app.tuition_posts p
   where a.id = p_application_id and p.id = a.post_id and a.status = 'pending'
     and ((a.initiated_by = 'tutor'   and p.student_id = auth.uid())    -- student answers an application
       or (a.initiated_by = 'student' and a.tutor_id   = auth.uid()));  -- tutor answers an invitation
  if not found then
    raise exception 'You can only decline a pending application or invitation that is waiting for your answer.';
  end if;
end;
$$;

create or replace function app.withdraw_application(p_application_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update app.applications a set status = 'withdrawn'
    from app.tuition_posts p
   where a.id = p_application_id and p.id = a.post_id and a.status = 'pending'
     and ((a.initiated_by = 'tutor'   and a.tutor_id   = auth.uid())    -- tutor withdraws their application
       or (a.initiated_by = 'student' and p.student_id = auth.uid()));  -- student withdraws their invitation
  if not found then
    raise exception 'You can only withdraw a pending application or invitation that you started.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Permissions. New functions start out executable by everyone (Postgres
--    default), so take that away first. The scoring helpers are internal.
-- ---------------------------------------------------------------------------
revoke all on function
  app.pt(double precision, double precision),
  app.budget_fit(integer, integer, integer, integer),
  app.match_score(numeric, double precision, numeric, boolean, numeric, integer),
  app.match_reasons(numeric, double precision, boolean, numeric, boolean, numeric, integer),
  app.set_my_location(double precision, double precision),
  app.hide_my_location(),
  app.set_post_location(uuid, double precision, double precision),
  app.map_for_me(double precision, double precision, double precision, smallint, uuid),
  app.invite_tutor(uuid, uuid, text)
from public, anon, authenticated;

grant execute on function
  app.set_my_location(double precision, double precision),
  app.hide_my_location(),
  app.set_post_location(uuid, double precision, double precision),
  app.map_for_me(double precision, double precision, double precision, smallint, uuid),
  app.invite_tutor(uuid, uuid, text)
to authenticated;

grant execute on function
  app.pt(double precision, double precision),
  app.budget_fit(integer, integer, integer, integer),
  app.match_score(numeric, double precision, numeric, boolean, numeric, integer),
  app.match_reasons(numeric, double precision, boolean, numeric, boolean, numeric, integer),
  app.set_my_location(double precision, double precision),
  app.hide_my_location(),
  app.set_post_location(uuid, double precision, double precision),
  app.map_for_me(double precision, double precision, double precision, smallint, uuid),
  app.invite_tutor(uuid, uuid, text)
to service_role;
