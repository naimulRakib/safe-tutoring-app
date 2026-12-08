-- =============================================================================
-- 007_fees.sql
-- Monthly fee record for an agreement. The app never touches money: this is a
-- shared record both people agree on, so "did you pay for November?" has one
-- answer.
--
--   * The STUDENT marks a month paid (amount, how) -> it waits for the tutor.
--   * The TUTOR confirms "received" or answers "not received" (the student can
--     then mark it again). The tutor can also record a payment directly.
--   * Once confirmed, a month is settled and cannot be changed.
--
-- One row per agreement per month. Changes only through the functions below.
-- =============================================================================

create type app.payment_method as enum ('cash', 'bkash', 'nagad', 'rocket', 'bank', 'other');
create type app.payment_status as enum ('paid', 'confirmed', 'disputed');

create table app.fee_payments (
  id           uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references app.agreements (id) on delete cascade,
  month        date not null check (extract(day from month) = 1),      -- first day of the month it pays for
  amount       integer not null check (amount between 1 and 500000),   -- taka
  method       app.payment_method not null,
  note         text check (char_length(note) <= 200),
  status       app.payment_status not null,
  marked_by    uuid not null references app.profiles (id) on delete cascade,
  marked_at    timestamptz not null default now(),
  answered_at  timestamptz,
  unique (agreement_id, month)
);

alter table app.fee_payments enable row level security;
create policy "the two people read" on app.fee_payments for select
  using (exists (select 1 from app.agreements g where g.id = agreement_id and (select auth.uid()) in (g.tutor_id, g.student_id)));

revoke all on app.fee_payments from public, anon, authenticated;
grant select on app.fee_payments to authenticated;
grant all on app.fee_payments to service_role;

-- "December 2026"
create function app.month_label(p_month date) returns text
language sql immutable set search_path = ''
as $$ select to_char(p_month, 'FMMonth YYYY') $$;
revoke all on function app.month_label(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Mark a month paid (student) or record it received (tutor).
-- ---------------------------------------------------------------------------
create function app.record_fee_payment(
  p_agreement_id uuid, p_month date, p_amount integer, p_method app.payment_method, p_note text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  g app.agreements; v_month date := date_trunc('month', p_month)::date; v_id uuid;
  v_now_month date := date_trunc('month', now() at time zone 'Asia/Dhaka')::date;
  v_last date; v_old app.fee_payments; v_is_tutor boolean;
  v_text text;
begin
  select * into g from app.agreements where id = p_agreement_id;
  if g.id is null or auth.uid() not in (g.tutor_id, g.student_id) then raise exception 'Agreement not found.'; end if;
  if g.status not in ('active', 'ended') then raise exception 'Fees are recorded once the terms are agreed.'; end if;
  v_is_tutor := auth.uid() = g.tutor_id;

  -- From the first month of the agreement; up to next month (paying in advance), or the month it ended.
  v_last := case when g.status = 'ended' then date_trunc('month', g.ended_at at time zone 'Asia/Dhaka')::date
                 else (v_now_month + interval '1 month')::date end;
  if v_month is null or v_month < date_trunc('month', g.start_date)::date or v_month > v_last then
    raise exception 'Please choose a month this agreement covers.';
  end if;
  if p_amount is null or p_amount not between 1 and 500000 then raise exception 'Please enter the amount in taka.'; end if;
  if p_method is null then raise exception 'Please choose how it was paid.'; end if;
  if char_length(btrim(coalesce(p_note, ''))) > 200 then raise exception 'The note can be at most 200 characters.'; end if;

  select * into v_old from app.fee_payments where agreement_id = g.id and month = v_month for update;
  if v_old.status = 'confirmed' then raise exception 'That month is already settled.'; end if;
  if v_old.status = 'paid' and not v_is_tutor then raise exception 'You already marked that month paid; the tutor will confirm it.'; end if;

  insert into app.fee_payments (agreement_id, month, amount, method, note, status, marked_by, marked_at, answered_at)
  values (g.id, v_month, p_amount, p_method, nullif(btrim(coalesce(p_note, '')), ''),
          case when v_is_tutor then 'confirmed'::app.payment_status else 'paid'::app.payment_status end,
          auth.uid(), now(), case when v_is_tutor then now() end)
  on conflict (agreement_id, month) do update
     set amount = excluded.amount, method = excluded.method, note = excluded.note, status = excluded.status,
         marked_by = excluded.marked_by, marked_at = excluded.marked_at, answered_at = excluded.answered_at
  returning id into v_id;

  v_text := 'Tk ' || to_char(p_amount, 'FM999,999') || ' for ' || app.month_label(v_month) || ' (' || p_method::text || ')';
  if v_is_tutor then
    perform app.notify(g.student_id, 'fee', app.display_name(g.tutor_id) || ' recorded your payment as received', v_text,
                       '/chat/' || g.application_id, v_id);
  else
    perform app.notify(g.tutor_id, 'fee', app.display_name(g.student_id) || ' marked a fee as paid',
                       v_text || '. Please confirm you received it.', '/chat/' || g.application_id, v_id);
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- The tutor answers a payment the student marked.
-- ---------------------------------------------------------------------------
create function app.confirm_fee_payment(p_payment_id uuid, p_received boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare f app.fee_payments; g app.agreements;
begin
  select * into f from app.fee_payments where id = p_payment_id for update;
  if f.id is null then raise exception 'Payment not found.'; end if;
  select * into g from app.agreements where id = f.agreement_id;
  if not coalesce(auth.uid() in (g.tutor_id, g.student_id), false) then raise exception 'Payment not found.'; end if;
  if auth.uid() <> g.tutor_id then raise exception 'Only the tutor confirms a payment.'; end if;
  if f.status <> 'paid' then raise exception 'That payment is not waiting for an answer.'; end if;

  update app.fee_payments
     set status = case when p_received then 'confirmed'::app.payment_status else 'disputed'::app.payment_status end, answered_at = now()
   where id = f.id;

  perform app.notify(g.student_id, 'fee',
    case when p_received then app.display_name(g.tutor_id) || ' confirmed your payment'
         else app.display_name(g.tutor_id) || ' says the payment was not received' end,
    'Tk ' || to_char(f.amount, 'FM999,999') || ' for ' || app.month_label(f.month)
      || case when p_received then '' else '. Please check and mark it again, or talk in the chat.' end,
    '/chat/' || g.application_id, f.id);
end;
$$;

revoke all on function app.record_fee_payment(uuid, date, integer, app.payment_method, text), app.confirm_fee_payment(uuid, boolean)
  from public, anon, authenticated;
grant execute on function app.record_fee_payment(uuid, date, integer, app.payment_method, text), app.confirm_fee_payment(uuid, boolean)
  to authenticated, service_role;
