-- =============================================================================
-- 004_sos.sql
-- The SOS button. Anyone signed in can raise an alert; while it is active their
-- phone sends its position every few seconds. Admins see active alerts, the
-- person's name, phone and emergency contact, and where they were last seen.
--
--   * Alerts and pings are not readable or writable directly by users; every
--     step goes through a function that only touches the caller's OWN alert.
--   * The emergency contact is private: not even the other side of an accepted
--     application can read it. Only the owner (and admins, inside an alert).
--   * No SMS or email is sent from here: admins see alerts in the app.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Emergency contact (set through a function, so it is never readable by others).
-- ---------------------------------------------------------------------------
alter table app.profiles
  add column emergency_name  text check (char_length(emergency_name) between 2 and 80),
  add column emergency_phone text check (emergency_phone ~ '^\+?[0-9]{10,15}$');
-- Deliberately NOT in any column grant: the existing select grant lists columns explicitly.

create function app.set_emergency_contact(p_name text, p_phone text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_phone text := regexp_replace(coalesce(p_phone, ''), '[\s\-()]', '', 'g');
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 80 then raise exception 'Please enter your emergency contact''s name.'; end if;
  if v_phone !~ '^\+?[0-9]{10,15}$' then raise exception 'Enter a phone number like 01712345678.'; end if;
  update app.profiles set emergency_name = btrim(p_name), emergency_phone = v_phone where id = auth.uid();
end;
$$;

create function app.my_emergency_contact() returns table (contact_name text, contact_phone text)
language sql stable security definer set search_path = ''
as $$ select p.emergency_name, p.emergency_phone from app.profiles p where p.id = auth.uid() $$;

-- ---------------------------------------------------------------------------
-- 2. Alerts and position pings.
-- ---------------------------------------------------------------------------
create type app.alert_status as enum ('active', 'resolved');

create table app.safety_alerts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references app.profiles (id) on delete cascade,
  session_id  uuid references app.class_sessions (id) on delete set null,   -- the class they were in, if any
  status      app.alert_status not null default 'active',
  note        text check (char_length(note) <= 500),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references app.profiles (id) on delete set null
);
-- One active alert per person: pressing the button twice cannot create two.
create unique index safety_one_active_per_user on app.safety_alerts (user_id) where status = 'active';
create index safety_alerts_status_idx on app.safety_alerts (status, created_at desc);

create table app.safety_pings (
  id          bigint generated always as identity primary key,
  alert_id    uuid not null references app.safety_alerts (id) on delete cascade,
  location    geography(Point, 4326) not null,
  recorded_at timestamptz not null default now()
);
create index safety_pings_alert_idx on app.safety_pings (alert_id, recorded_at desc);

alter table app.safety_alerts enable row level security;
alter table app.safety_pings  enable row level security;
create policy "the person, or an admin, reads the alert" on app.safety_alerts for select
  using (user_id = (select auth.uid()) or app.is_admin());
-- (no policy on safety_pings: nobody reads pings directly; admins use admin_alert_trail())

revoke all on app.safety_alerts, app.safety_pings from public, anon, authenticated;
grant select (id, user_id, session_id, status, note, created_at, resolved_at) on app.safety_alerts to authenticated;
grant all on app.safety_alerts, app.safety_pings to service_role;

-- ---------------------------------------------------------------------------
-- 3. What the person does.
-- ---------------------------------------------------------------------------
create function app.start_sos(p_lat double precision, p_lng double precision, p_session_id uuid default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if p_lat is null or p_lng is null or p_lat not between 20.5 and 26.7 or p_lng not between 88.0 and 92.7 then
    raise exception 'We could not read a valid location.';
  end if;
  if p_session_id is not null and not exists (select 1 from app.class_sessions cs where cs.id = p_session_id and app.is_party(cs.application_id)) then
    p_session_id := null;   -- never attach someone else's class
  end if;

  select id into v_id from app.safety_alerts where user_id = auth.uid() and status = 'active';
  if v_id is null then
    insert into app.safety_alerts (user_id, session_id) values (auth.uid(), p_session_id) returning id into v_id;
  end if;
  insert into app.safety_pings (alert_id, location) values (v_id, app.pt(p_lat, p_lng));
  return v_id;
end;
$$;

-- A new position. At most one every 4 seconds, and 3000 in total, so it cannot be used to flood the table.
create function app.add_sos_ping(p_alert_id uuid, p_lat double precision, p_lng double precision) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_lat is null or p_lng is null or p_lat not between 20.5 and 26.7 or p_lng not between 88.0 and 92.7 then
    raise exception 'We could not read a valid location.';
  end if;
  if not exists (select 1 from app.safety_alerts where id = p_alert_id and user_id = auth.uid() and status = 'active') then
    raise exception 'This alert is not active.';
  end if;
  if exists (select 1 from app.safety_pings where alert_id = p_alert_id and recorded_at > now() - interval '4 seconds') then return; end if;
  if (select count(*) from app.safety_pings where alert_id = p_alert_id) >= 3000 then return; end if;
  insert into app.safety_pings (alert_id, location) values (p_alert_id, app.pt(p_lat, p_lng));
end;
$$;

-- The person stops it ("I'm safe"), or an admin closes it after contact.
create function app.resolve_sos(p_alert_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update app.safety_alerts set status = 'resolved', resolved_at = now(), resolved_by = auth.uid(),
         note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_alert_id and status = 'active' and (user_id = auth.uid() or app.is_admin());
  if not found then raise exception 'This alert was not found, or is already closed.'; end if;
end;
$$;

-- Is my alert still active? (So the SOS bar survives moving between pages.)
create function app.my_active_sos() returns table (alert_id uuid, started_at timestamptz)
language sql stable security definer set search_path = ''
as $$ select id, created_at from app.safety_alerts where user_id = auth.uid() and status = 'active' $$;

-- ---------------------------------------------------------------------------
-- 4. What an admin sees.
-- ---------------------------------------------------------------------------
create function app.admin_sos_feed() returns table (
  alert_id uuid, user_id uuid, user_name text, user_phone text, user_role app.user_role,
  emergency_name text, emergency_phone text, session_id uuid, status app.alert_status,
  started_at timestamptz, resolved_at timestamptz, note text,
  last_lat double precision, last_lng double precision, last_ping_at timestamptz, ping_count integer
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can see SOS alerts.'; end if;
  return query
    select a.id, a.user_id, p.full_name, p.phone, p.role, p.emergency_name, p.emergency_phone, a.session_id,
           a.status, a.created_at, a.resolved_at, a.note,
           public.st_y(lp.location::public.geometry), public.st_x(lp.location::public.geometry), lp.recorded_at,
           (select count(*)::int from app.safety_pings sp where sp.alert_id = a.id)
      from app.safety_alerts a
      join app.profiles p on p.id = a.user_id
      left join lateral (select sp.location, sp.recorded_at from app.safety_pings sp where sp.alert_id = a.id order by sp.recorded_at desc limit 1) lp on true
     where a.status = 'active' or a.resolved_at > now() - interval '24 hours'
     order by (a.status = 'active') desc, a.created_at desc
     limit 100;
end;
$$;

create function app.admin_alert_trail(p_alert_id uuid) returns table (lat double precision, lng double precision, recorded_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can see SOS alerts.'; end if;
  return query
    select public.st_y(sp.location::public.geometry), public.st_x(sp.location::public.geometry), sp.recorded_at
      from app.safety_pings sp where sp.alert_id = p_alert_id order by sp.recorded_at limit 500;
end;
$$;

revoke all on function
  app.set_emergency_contact(text, text), app.my_emergency_contact(),
  app.start_sos(double precision, double precision, uuid), app.add_sos_ping(uuid, double precision, double precision),
  app.resolve_sos(uuid, text), app.my_active_sos(), app.admin_sos_feed(), app.admin_alert_trail(uuid)
from public, anon, authenticated;
grant execute on function
  app.set_emergency_contact(text, text), app.my_emergency_contact(),
  app.start_sos(double precision, double precision, uuid), app.add_sos_ping(uuid, double precision, double precision),
  app.resolve_sos(uuid, text), app.my_active_sos(), app.admin_sos_feed(), app.admin_alert_trail(uuid)
to authenticated, service_role;
