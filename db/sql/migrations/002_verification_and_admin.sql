-- =============================================================================
-- 002_verification_and_admin.sql
-- Tutor verification (upload a student ID / certificate, an admin approves it,
-- the tutor gets the verified badge) and the admin flag it needs.
--
--   * profiles.is_admin can NOT be set by any user. The owner sets it once with
--     `npm run admin:grant -- someone@example.com`.
--   * Documents live in a PRIVATE storage bucket, each in a folder named after
--     the uploader. Only that person and admins can read them (signed links).
--   * tutor_details.is_verified changes ONLY through app.review_verification().
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. The admin flag and its check.
-- ---------------------------------------------------------------------------
alter table app.profiles add column is_admin boolean not null default false;
grant select (is_admin) on app.profiles to authenticated;   -- own row only (row-level security)
-- not granted for update: nobody can make themselves an admin

create function app.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select p.is_admin from app.profiles p where p.id = auth.uid()), false) $$;

revoke all on function app.is_admin() from public, anon;
grant execute on function app.is_admin() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Verification requests.
-- ---------------------------------------------------------------------------
create type app.verification_kind   as enum ('student_id', 'certificate');
create type app.verification_status as enum ('pending', 'approved', 'rejected');

create table app.verification_requests (
  id            uuid primary key default gen_random_uuid(),
  tutor_id      uuid not null references app.tutor_details (profile_id) on delete cascade,
  kind          app.verification_kind not null,
  -- The file's path in the private "verification" bucket; it must be inside the tutor's own folder.
  document_path text not null check (document_path like tutor_id::text || '/%' and char_length(document_path) <= 300),
  status        app.verification_status not null default 'pending',
  note          text check (char_length(note) <= 500),     -- the admin's reason, shown to the tutor
  created_at    timestamptz not null default now(),
  reviewed_by   uuid references app.profiles (id) on delete set null,
  reviewed_at   timestamptz
);

-- A tutor can have only one request waiting at a time.
create unique index verification_one_pending_per_tutor on app.verification_requests (tutor_id) where status = 'pending';
create index verification_requests_status_idx on app.verification_requests (status, created_at);

alter table app.verification_requests enable row level security;
create policy "tutor or admin reads" on app.verification_requests for select
  using (tutor_id = (select auth.uid()) or app.is_admin());
create policy "tutor submits own" on app.verification_requests for insert
  with check (tutor_id = (select auth.uid()));

revoke all on app.verification_requests from public, anon, authenticated;
grant select on app.verification_requests to authenticated;
grant insert (tutor_id, kind, document_path) on app.verification_requests to authenticated;  -- status stays 'pending'
grant all on app.verification_requests to service_role;

-- Admin decides. Approving gives the verified badge; rejecting leaves it as it was.
create function app.review_verification(p_request_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_tutor uuid;
begin
  if not app.is_admin() then raise exception 'Only an admin can review verification requests.'; end if;

  update app.verification_requests
     set status = case when p_approve then 'approved'::app.verification_status else 'rejected'::app.verification_status end,
         note = nullif(btrim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_request_id and status = 'pending'
   returning tutor_id into v_tutor;
  if v_tutor is null then raise exception 'That request was not found, or has already been reviewed.'; end if;

  if p_approve then
    update app.tutor_details set is_verified = true where profile_id = v_tutor;
  end if;
end;
$$;

-- The admin's queue: who is asking, and where their document is.
create function app.admin_verification_queue() returns table (
  request_id uuid, tutor_id uuid, tutor_name text, institution text, kind app.verification_kind,
  document_path text, created_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can see the verification queue.'; end if;
  return query
    select v.id, v.tutor_id, p.full_name, td.institution, v.kind, v.document_path, v.created_at
      from app.verification_requests v
      join app.profiles p on p.id = v.tutor_id
      join app.tutor_details td on td.profile_id = v.tutor_id
     where v.status = 'pending'
     order by v.created_at;
end;
$$;

revoke all on function app.review_verification(uuid, boolean, text), app.admin_verification_queue() from public, anon, authenticated;
grant execute on function app.review_verification(uuid, boolean, text), app.admin_verification_queue() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. The private document bucket (4 MB: the hosting limit for an upload is ~4.5 MB).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('verification', 'verification', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = 4194304,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

drop policy if exists "verification: upload into your own folder" on storage.objects;
drop policy if exists "verification: read your own, admins read all" on storage.objects;

create policy "verification: upload into your own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'verification' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "verification: read your own, admins read all" on storage.objects for select to authenticated
  using (bucket_id = 'verification' and ((storage.foldername(name))[1] = (select auth.uid())::text or app.is_admin()));
