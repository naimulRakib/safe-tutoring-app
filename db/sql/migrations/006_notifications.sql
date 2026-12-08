-- =============================================================================
-- 006_notifications.sql
-- In-app notifications: "something happened that needs you". The DATABASE
-- writes them (triggers below), so every way a change can happen notifies the
-- same way, and nobody can fake one for someone else.
--
--   applications : new application / invitation, accepted, declined, filled, withdrawn
--   messages     : new message (one unread notice per conversation, kept fresh)
--   agreements   : terms proposed, accepted, declined, ended
--   classes      : a class scheduled or cancelled by the other person
--   verification : approved / not approved
--   reviews      : the tutor got a review
--
-- Users can only read their own and mark them read.
-- =============================================================================

create table app.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references app.profiles (id) on delete cascade,
  kind       text not null check (kind in ('application', 'invite', 'accepted', 'declined', 'filled', 'withdrawn',
                                           'message', 'agreement', 'class', 'verification', 'review', 'fee')),
  title      text not null check (char_length(title) <= 120),
  body       text check (char_length(body) <= 300),
  link       text not null check (link like '/%' and char_length(link) <= 200),
  ref_id     uuid,                       -- what it is about (e.g. the conversation), used to merge message notices
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index notifications_user_idx on app.notifications (user_id, created_at desc);
create index notifications_unread_idx on app.notifications (user_id) where read_at is null;
-- One UNREAD "new message" notice per conversation: later messages refresh it instead of piling up.
create unique index notifications_one_unread_message on app.notifications (user_id, ref_id) where read_at is null and kind = 'message';

alter table app.notifications enable row level security;
create policy "own notifications" on app.notifications for select using (user_id = (select auth.uid()));

revoke all on app.notifications from public, anon, authenticated;
grant select on app.notifications to authenticated;
grant all on app.notifications to service_role;

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------
create function app.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_ref uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_user is null then return; end if;
  if p_kind = 'message' then
    insert into app.notifications (user_id, kind, title, body, link, ref_id)
    values (p_user, p_kind, left(p_title, 120), left(p_body, 300), p_link, p_ref)
    on conflict (user_id, ref_id) where read_at is null and kind = 'message'
    do update set title = excluded.title, body = excluded.body, created_at = now();
  else
    insert into app.notifications (user_id, kind, title, body, link, ref_id)
    values (p_user, p_kind, left(p_title, 120), left(p_body, 300), p_link, p_ref);
  end if;
end;
$$;

create function app.display_name(p_user uuid) returns text
language sql stable security definer set search_path = ''
as $$ select coalesce((select full_name from app.profiles where id = p_user), 'Someone') $$;

-- "Sat 6 Dec, 4:30 PM" in Dhaka time
create function app.dhaka_label(p_at timestamptz) returns text
language sql stable set search_path = ''
as $$ select to_char(p_at at time zone 'Asia/Dhaka', 'Dy FMDD Mon, FMHH12:MI AM') $$;

revoke all on function app.notify(uuid, text, text, text, text, uuid), app.display_name(uuid), app.dhaka_label(timestamptz)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Applications
-- ---------------------------------------------------------------------------
create function app.on_application_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_student uuid; v_title text; v_link text := '/chat/' || new.id;
  v_starter uuid; v_answerer uuid;
begin
  select student_id, title into v_student, v_title from app.tuition_posts where id = new.post_id;
  v_starter  := case when new.initiated_by = 'tutor' then new.tutor_id else v_student end;
  v_answerer := case when new.initiated_by = 'tutor' then v_student else new.tutor_id end;

  if tg_op = 'INSERT' then
    if new.initiated_by = 'tutor' then
      perform app.notify(v_student, 'application', app.display_name(new.tutor_id) || ' applied to your request',
                         '“' || v_title || '”', v_link, new.id);
    else
      perform app.notify(new.tutor_id, 'invite', app.display_name(v_student) || ' invited you to teach',
                         '“' || v_title || '”', v_link, new.id);
    end if;
    return new;
  end if;

  if new.status = old.status then return new; end if;
  if new.status = 'accepted' then
    perform app.notify(v_starter, 'accepted', app.display_name(v_answerer) || ' accepted',
                       'Phone numbers are now visible in the conversation. Agree the terms there.', v_link, new.id);
  elsif new.status = 'rejected' then
    if exists (select 1 from app.applications where post_id = new.post_id and status = 'accepted' and id <> new.id) then
      perform app.notify(v_starter, 'filled', 'Request filled', '“' || v_title || '” went to another tutor.', v_link, new.id);
    else
      perform app.notify(v_starter, 'declined', app.display_name(v_answerer) || ' declined', '“' || v_title || '”', v_link, new.id);
    end if;
  elsif new.status = 'withdrawn' then
    perform app.notify(v_answerer, 'withdrawn', app.display_name(v_starter) || ' withdrew', '“' || v_title || '”', v_link, new.id);
  end if;
  return new;
end;
$$;

create trigger notify_application after insert or update of status on app.applications
  for each row execute function app.on_application_change();

-- ---------------------------------------------------------------------------
-- Messages: tell the other person. The first message of an invitation is sent
-- in the same step as the invitation itself, which already notified them.
-- ---------------------------------------------------------------------------
create function app.on_message() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare a app.applications; v_student uuid;
begin
  select * into a from app.applications where id = new.application_id;
  if a.created_at = now() then return new; end if;   -- same transaction as the invitation
  select student_id into v_student from app.tuition_posts where id = a.post_id;
  perform app.notify(case when new.sender_id = a.tutor_id then v_student else a.tutor_id end, 'message',
                     'New message from ' || app.display_name(new.sender_id), new.body, '/chat/' || a.id, a.id);
  return new;
end;
$$;

create trigger notify_message after insert on app.messages
  for each row execute function app.on_message();

-- ---------------------------------------------------------------------------
-- Agreements
-- ---------------------------------------------------------------------------
create function app.on_agreement_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_other uuid := case when new.proposed_by = new.tutor_id then new.student_id else new.tutor_id end;
  v_link text := '/chat/' || new.application_id;
  v_terms text := 'Tk ' || to_char(new.monthly_fee, 'FM999,999') || '/month, ' || cardinality(new.days) || ' days a week';
begin
  if tg_op = 'INSERT' then
    perform app.notify(v_other, 'agreement', app.display_name(new.proposed_by) || ' proposed tuition terms', v_terms, v_link, new.id);
  elsif new.status <> old.status then
    if new.status = 'active' then
      perform app.notify(new.proposed_by, 'agreement', app.display_name(v_other) || ' accepted your terms',
                         v_terms || '. The classes are on the calendar.', v_link, new.id);
    elsif new.status = 'declined' then
      perform app.notify(new.proposed_by, 'agreement', app.display_name(v_other) || ' declined your terms', v_terms, v_link, new.id);
    elsif new.status = 'ended' then
      perform app.notify(case when new.ended_by = new.tutor_id then new.student_id else new.tutor_id end, 'agreement',
                         app.display_name(new.ended_by) || ' ended the tuition agreement',
                         coalesce('“' || new.end_reason || '”', 'No reason given.'), v_link, new.id);
    end if;
  end if;
  return new;
end;
$$;

create trigger notify_agreement after insert or update of status on app.agreements
  for each row execute function app.on_agreement_change();

-- ---------------------------------------------------------------------------
-- Classes: only ones a PERSON scheduled or cancelled (not the agreement's
-- automatic calendar, which is announced by the agreement notice itself).
-- ---------------------------------------------------------------------------
create function app.on_class_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_student uuid; v_actor uuid := auth.uid(); v_other uuid;
begin
  select p.student_id into v_student from app.applications a join app.tuition_posts p on p.id = a.post_id where a.id = new.application_id;
  if v_actor is null or v_actor not in (v_student, new.tutor_id) then return new; end if;
  -- Ending an agreement cancels its future classes; the "ended" notice already says so.
  if new.agreement_id is not null and exists (select 1 from app.agreements where id = new.agreement_id and status = 'ended') then
    return new;
  end if;
  v_other := case when v_actor = new.tutor_id then v_student else new.tutor_id end;

  if tg_op = 'INSERT' and new.agreement_id is null then
    perform app.notify(v_other, 'class', app.display_name(v_actor) || ' scheduled a ' || case when new.kind = 'demo' then 'demo class' else 'class' end,
                       app.dhaka_label(new.scheduled_at) || ' · ' || new.duration_minutes || ' min', '/chat/' || new.application_id, new.id);
  elsif tg_op = 'UPDATE' and new.status = 'cancelled' and old.status <> 'cancelled' then
    perform app.notify(v_other, 'class', app.display_name(v_actor) || ' cancelled a class',
                       app.dhaka_label(new.scheduled_at), '/chat/' || new.application_id, new.id);
  end if;
  return new;
end;
$$;

create trigger notify_class after insert or update of status on app.class_sessions
  for each row execute function app.on_class_change();

-- ---------------------------------------------------------------------------
-- Verification and reviews
-- ---------------------------------------------------------------------------
create function app.on_verification_reviewed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = old.status then return new; end if;
  if new.status = 'approved' then
    perform app.notify(new.tutor_id, 'verification', 'You are verified', 'Your profile now shows the verified badge.', '/profile', new.id);
  elsif new.status = 'rejected' then
    perform app.notify(new.tutor_id, 'verification', 'Verification not approved',
                       coalesce(new.note, 'You can upload a clearer document from your profile.'), '/profile', new.id);
  end if;
  return new;
end;
$$;

create trigger notify_verification after update of status on app.verification_requests
  for each row execute function app.on_verification_reviewed();

create function app.on_review() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_tutor uuid;
begin
  select tutor_id into v_tutor from app.applications where id = new.application_id;
  perform app.notify(v_tutor, 'review', 'New review: ' || repeat('★', new.rating), new.comment, '/tutors/' || v_tutor, new.id);
  return new;
end;
$$;

create trigger notify_review after insert on app.reviews
  for each row execute function app.on_review();

revoke all on function app.on_application_change(), app.on_message(), app.on_agreement_change(), app.on_class_change(),
  app.on_verification_reviewed(), app.on_review() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- What users can call
-- ---------------------------------------------------------------------------
-- Mark mine as read: all of them, or (p_link) the ones about one page, e.g. the
-- conversation just opened. Also clears my read notices older than 90 days.
create function app.mark_notifications_read(p_link text default null) returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_n integer;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  update app.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_link is null or link = p_link);
  get diagnostics v_n = row_count;
  delete from app.notifications where user_id = auth.uid() and read_at < now() - interval '90 days';
  return v_n;
end;
$$;

revoke all on function app.mark_notifications_read(text) from public, anon, authenticated;
grant execute on function app.mark_notifications_read(text) to authenticated, service_role;
