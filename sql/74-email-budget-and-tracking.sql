-- 74-email-budget-and-tracking.sql   APPLY. The daily email budget and the
-- tracking of lead emails (round 2026-12-29, items 11 and 20).
-- ADDITIVE ONLY: two new tables (email_log, email_budget_state), their
-- indexes, eight new functions and their grants. No existing table, column,
-- row, policy, trigger or function is changed or removed.
-- WHY: the email provider's free plan stops at 100 emails a day. Cuna's own
-- code now counts each email it hands over, by New York day. When the day is
-- full an email is HELD and goes out with the next daily job, leads first.
-- Nothing is dropped. A verification code is never held (it would be
-- worthless tomorrow): it is sent, or the person is told to try again.
-- WHAT email_log HOLDS: what kind of email, an id of Cuna's own row it is
-- about, a state, a New York date, the provider's id for the email, and
-- times (delivered, opened, clicked). NEVER an address, a subject or a body:
-- there is no column for one.
-- WHO MAY DO WHAT:
--   anon                  nothing
--   authenticated         nothing, except an admin may run admin_email_budget()
--   service_role          read the two tables; write only through the functions
-- UNTIL THIS IS APPLIED, and with EMAIL_BUDGET_ENABLED unset, the site works
-- exactly as today: the server asks for email_reserve(), is told it does not
-- exist, and sends as it always did. /admin -> Today shows no email budget.
-- Prove it first with 74-email-budget-and-tracking-test.sql (role
-- simulation, ends in rollback). Then run this in a NEW Supabase SQL editor
-- tab as ONE script. Check afterwards with
-- 74-email-budget-and-tracking-verify.sql. Reverse with
-- 74-email-budget-and-tracking-rollback.sql.
-- If it is already applied, the first block stops with a STOP message and
-- nothing changes.
begin;

-- Guard: this script only adds things. If any of it is already there, stop
-- before anything changes.
do $g$
begin
  if to_regclass('public.email_log') is not null or to_regclass('public.email_budget_state') is not null then
    raise exception '%', 'STOP: email_log or email_budget_state already exists. Has 74-email-budget-and-tracking.sql already run?';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace
              where s.nspname = 'public'
                and p.proname in ('email_reserve', 'email_settle', 'email_event', 'email_click', 'email_held',
                                  'email_attempt', 'email_lead_counts', 'admin_email_budget')) then
    raise exception '%', 'STOP: a function of 74-email-budget-and-tracking.sql already exists.';
  end if;
  if to_regclass('public.profiles') is null then
    raise exception '%', 'STOP: profiles is missing.';
  end if;
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception '%', format('STOP: run this as postgres (the SQL editor). You are %s.', current_user);
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role')
     or not exists (select 1 from pg_roles where rolname = 'anon')
     or not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise exception '%', 'STOP: the anon, authenticated or service_role role is missing.';
  end if;
end
$g$;

-- ---------------------------------------------------------------------------
-- 1. THE TABLES.
--    email_log: one row per email Cuna's own code hands (or wants to hand) to
--    the email provider. Every column is an id, a word from a short fixed
--    list, a whole number, a date or a time. There is NO address, NO subject
--    and NO body column, and the two text columns that are not from a fixed
--    list are held to a shape that cannot carry an address (no "@", no
--    space): kind is lower-case letters and underscores, provider_id is the
--    provider's own id for the email.
--    ref_id is the id of Cuna's own row the email is about (an inquiry, a
--    conversation, a listing or a person), so a held email can be built
--    again from that row the next day. It is a uuid, never text.
-- ---------------------------------------------------------------------------
create table public.email_log (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind ~ '^[a-z_]{1,40}$'),
  priority     smallint not null check (priority between 1 and 3),
  ref_id       uuid,
  status       text not null check (status in ('reserved', 'sent', 'held', 'failed', 'cancelled')),
  send_on      date not null,
  provider_id  text check (provider_id is null or provider_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  attempts     smallint not null default 0 check (attempts between 0 and 100),
  delivered_at timestamptz,
  opened_at    timestamptz,
  clicked_at   timestamptz,
  created_at   timestamptz not null default clock_timestamp(),
  updated_at   timestamptz not null default clock_timestamp()
);
create index email_log_day_idx on public.email_log (send_on, status);
create index email_log_provider_idx on public.email_log (provider_id) where provider_id is not null;
create index email_log_ref_idx on public.email_log (ref_id, kind);
create index email_log_held_idx on public.email_log (priority, created_at) where status = 'held';
create index email_log_created_idx on public.email_log (created_at desc);

alter table public.email_log enable row level security;
revoke all on table public.email_log from public, anon, authenticated, service_role;
grant select on table public.email_log to service_role;

-- The limits the server last counted with (they are settings in Vercel), so
-- the admin page can say "N of 100" with the number really in use. One row.
create table public.email_budget_state (
  one         boolean primary key default true check (one),
  daily_limit integer not null default 100 check (daily_limit between 1 and 100000),
  lead_limit  integer not null default 90 check (lead_limit between 0 and 100000),
  other_limit integer not null default 70 check (other_limit between 0 and 100000),
  updated_at  timestamptz not null default clock_timestamp()
);
insert into public.email_budget_state default values;
alter table public.email_budget_state enable row level security;
revoke all on table public.email_budget_state from public, anon, authenticated, service_role;
grant select on table public.email_budget_state to service_role;

-- ---------------------------------------------------------------------------
-- 2. RESERVE. Asked before every email. One caller at a time (a lock held to
--    the end of the transaction), so two emails at once cannot both take the
--    last place of the day.
--    The day is a New York day. p_send_on is for an email handed to the
--    provider now with a send time on a later New York day: it counts on
--    the day it goes out. A day in the past counts as today.
--    p_priority: 1 a lead (tour request, question, message to a poster,
--                  email to an outside agent)
--                2 a reply to a renter, a verification code
--                3 everything else
--    Priority 1 and 2 may use p_lead places of the day, priority 3 p_other.
--    p_mode: 'hold'    full -> a held row for the next day (answer 'held')
--            'refuse'  full -> nothing is kept (answer 'full'). For a code
--                      that is worthless tomorrow.
--            'count'   never refused: counted and sent. For the few emails
--                      that cannot be built again from a row.
--    Answer: { decision: 'send' | 'held' | 'full', id, used, send_on }.
-- ---------------------------------------------------------------------------
create function public.email_reserve(
  p_kind text, p_priority integer, p_ref uuid, p_mode text default 'hold', p_send_on date default null,
  p_daily integer default 100, p_lead integer default 90, p_other integer default 70)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  -- cuna74budget
  v_today date := (clock_timestamp() at time zone 'America/New_York')::date;
  v_day   date;
  v_mode  text := coalesce(p_mode, 'hold');
  v_daily integer := greatest(1, least(coalesce(p_daily, 100), 100000));
  v_lead  integer;
  v_other integer;
  v_cap   integer;
  v_used  integer;
  v_id    uuid;
begin
  if p_kind is null or p_kind !~ '^[a-z_]{1,40}$' then
    raise exception 'email_reserve: bad kind' using errcode = '22023';
  end if;
  if p_priority is null or p_priority < 1 or p_priority > 3 then
    raise exception 'email_reserve: bad priority' using errcode = '22023';
  end if;
  if v_mode not in ('hold', 'refuse', 'count') then
    raise exception 'email_reserve: bad mode' using errcode = '22023';
  end if;
  v_lead  := greatest(0, least(coalesce(p_lead, 90), v_daily));
  v_other := greatest(0, least(coalesce(p_other, 70), v_lead));
  v_cap   := case when p_priority <= 2 then v_lead else v_other end;
  v_day   := coalesce(p_send_on, v_today);
  if v_day < v_today then v_day := v_today; end if;
  if v_day > v_today + 2 then v_day := v_today + 2; end if;

  perform pg_advisory_xact_lock(hashtext('cuna.email_budget'));

  update public.email_budget_state
     set daily_limit = v_daily, lead_limit = v_lead, other_limit = v_other, updated_at = clock_timestamp()
   where daily_limit <> v_daily or lead_limit <> v_lead or other_limit <> v_other;

  select count(*) into v_used from public.email_log e
   where e.send_on = v_day and e.status in ('reserved', 'sent');

  if v_mode = 'count' or v_used < v_cap then
    insert into public.email_log (kind, priority, ref_id, status, send_on)
    values (p_kind, p_priority, p_ref, 'reserved', v_day)
    returning id into v_id;
    return jsonb_build_object('decision', 'send', 'id', v_id, 'used', v_used + 1, 'send_on', v_day);
  end if;

  if v_mode = 'refuse' then
    return jsonb_build_object('decision', 'full', 'id', null, 'used', v_used, 'send_on', v_day);
  end if;

  -- Held. One held row per kind and row it is about: a second message in the
  -- same conversation, or the same email asked for again, adds no second row.
  if p_ref is not null then
    select e.id into v_id from public.email_log e
     where e.status = 'held' and e.kind = p_kind and e.ref_id = p_ref
     order by e.created_at limit 1
     for update;
  end if;
  if v_id is not null then
    update public.email_log set send_on = v_day + 1, updated_at = clock_timestamp() where id = v_id;
  else
    insert into public.email_log (kind, priority, ref_id, status, send_on)
    values (p_kind, p_priority, p_ref, 'held', v_day + 1)
    returning id into v_id;
  end if;
  return jsonb_build_object('decision', 'held', 'id', v_id, 'used', v_used, 'send_on', v_day + 1);
end
$fn$;
revoke all on function public.email_reserve(text, integer, uuid, text, date, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.email_reserve(text, integer, uuid, text, date, integer, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 3. SETTLE. What became of a reserved email.
--    reserved -> sent (with the provider's id), failed, cancelled
--    sent     -> cancelled   (a scheduled email that was withdrawn: its
--                             place is free again)
--    held     -> cancelled, failed
--    With p_id null and status 'cancelled' the row is found by the
--    provider's id (a scheduled email withdrawn later, by another request).
--    A failed or cancelled row counts toward no day.
-- ---------------------------------------------------------------------------
create function public.email_settle(p_id uuid, p_status text, p_provider_id text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_pid text := nullif(left(btrim(coalesce(p_provider_id, '')), 100), '');
begin
  if p_status is null or p_status not in ('sent', 'failed', 'cancelled') then
    raise exception 'email_settle: bad status' using errcode = '22023';
  end if;
  -- Anything that is not shaped like an id is not kept.
  if v_pid is not null and v_pid !~ '^[A-Za-z0-9_-]{1,100}$' then v_pid := null; end if;

  if p_id is null then
    if v_pid is null or p_status <> 'cancelled' then return false; end if;
    update public.email_log set status = 'cancelled', updated_at = clock_timestamp()
     where provider_id = v_pid and status in ('reserved', 'sent');
    return found;
  end if;

  update public.email_log
     set status = p_status, provider_id = coalesce(v_pid, provider_id), updated_at = clock_timestamp()
   where id = p_id
     and (status = 'reserved'
          or (status = 'sent' and p_status = 'cancelled')
          or (status = 'held' and p_status in ('cancelled', 'failed')));
  return found;
end
$fn$;
revoke all on function public.email_settle(uuid, text, text) from public, anon, authenticated;
grant execute on function public.email_settle(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. EVENT. The email provider says an email was delivered or opened. Found
--    by the provider's id. The first time is kept; a repeat changes nothing.
--    An email that was opened was delivered.
-- ---------------------------------------------------------------------------
create function public.email_event(p_provider_id text, p_event text, p_at timestamptz default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_pid text := nullif(left(btrim(coalesce(p_provider_id, '')), 100), '');
  v_at  timestamptz := least(coalesce(p_at, clock_timestamp()), clock_timestamp());
begin
  if v_pid is null or v_pid !~ '^[A-Za-z0-9_-]{1,100}$' then return false; end if;
  if p_event = 'delivered' then
    update public.email_log
       set delivered_at = coalesce(delivered_at, v_at),
           status = case when status = 'reserved' then 'sent' else status end,
           updated_at = clock_timestamp()
     where provider_id = v_pid;
  elsif p_event = 'opened' then
    update public.email_log
       set opened_at = coalesce(opened_at, v_at), delivered_at = coalesce(delivered_at, v_at),
           status = case when status = 'reserved' then 'sent' else status end,
           updated_at = clock_timestamp()
     where provider_id = v_pid;
  else
    return false;
  end if;
  return found;
end
$fn$;
revoke all on function public.email_event(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.email_event(text, text, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- 5. CLICK. "Post your Cuna free" in a lead email to an outside agent was
--    followed. Counted on Cuna's own side: p_ref is the conversation the
--    link was made for. The newest lead email of that conversation is
--    marked, once.
-- ---------------------------------------------------------------------------
create function public.email_click(p_ref uuid, p_at timestamptz default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_at timestamptz := least(coalesce(p_at, clock_timestamp()), clock_timestamp());
begin
  if p_ref is null then return false; end if;
  update public.email_log
     set clicked_at = v_at, updated_at = clock_timestamp()
   where id = (select e.id from public.email_log e
                where e.ref_id = p_ref and e.kind = 'outside_lead' and e.status = 'sent'
                order by e.created_at desc limit 1)
     and clicked_at is null;
  return found;
end
$fn$;
revoke all on function public.email_click(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.email_click(uuid, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- 6. THE HELD EMAILS that are due (their New York day has come), leads
--    first, then oldest first. Ids and kinds only.
-- ---------------------------------------------------------------------------
create function public.email_held(p_limit integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = public
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'kind', h.kind, 'ref', h.ref_id, 'priority', h.priority, 'attempts', h.attempts)
                            order by h.priority, h.created_at), '[]'::jsonb)
    from (select e.id, e.kind, e.ref_id, e.priority, e.attempts, e.created_at
            from public.email_log e
           where e.status = 'held'
             and e.send_on <= (clock_timestamp() at time zone 'America/New_York')::date
           order by e.priority, e.created_at
           limit greatest(1, least(coalesce(p_limit, 50), 200))) h
$fn$;
revoke all on function public.email_held(integer) from public, anon, authenticated;
grant execute on function public.email_held(integer) to service_role;

-- A held email could not be sent on its day (the provider refused, or the
-- row it is about could not be read). It stays held and is tried again with
-- the next daily job. After p_max tries it is marked failed, which the admin
-- page counts, so it never disappears without a trace.
create function public.email_attempt(p_id uuid, p_max integer default 5)
returns text
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_status text;
begin
  update public.email_log
     set attempts = least(attempts + 1, 100),
         status = case when attempts + 1 >= greatest(1, coalesce(p_max, 5)) then 'failed' else status end,
         updated_at = clock_timestamp()
   where id = p_id and status = 'held'
  returning status into v_status;
  return v_status;
end
$fn$;
revoke all on function public.email_attempt(uuid, integer) from public, anon, authenticated;
grant execute on function public.email_attempt(uuid, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 7. THE NUMBERS FOR /admin. Counts only.
--    email_lead_counts: lead emails of the last p_days days: sent, delivered,
--    opened, replied, clicked. "Replied" is counted from messages that
--    already exist: the poster (or the outside agent) wrote in that
--    conversation after the lead email. A tour request or a question is
--    answered by email outside Cuna, so it can never count as replied.
--    The messaging tables are looked up by name, so this works whether or
--    not 53-growth.sql and 57-outside-messaging.sql are applied.
-- ---------------------------------------------------------------------------
create function public.email_lead_counts(p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_since timestamptz := clock_timestamp() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 366)));
  v_sent int; v_delivered int; v_opened int; v_clicked int;
  v_replied int := 0;
  n int;
begin
  select count(*), count(*) filter (where e.delivered_at is not null),
         count(*) filter (where e.opened_at is not null), count(*) filter (where e.clicked_at is not null)
    into v_sent, v_delivered, v_opened, v_clicked
    from public.email_log e
   where e.status = 'sent' and e.created_at >= v_since
     and e.kind in ('inquiry_lead', 'message_lead', 'outside_lead');

  if to_regclass('public.conversations') is not null and to_regclass('public.conversation_messages') is not null then
    execute $q$
      select count(*) from public.email_log e
       where e.status = 'sent' and e.kind = 'message_lead' and e.created_at >= $1
         and exists (select 1 from public.conversations c
                       join public.conversation_messages m on m.conversation_id = c.id
                      where c.id = e.ref_id and m.sender_id = c.poster_id and m.created_at > e.created_at)
    $q$ into n using v_since;
    v_replied := v_replied + coalesce(n, 0);
  end if;
  if to_regclass('public.outside_messages') is not null then
    execute $q$
      select count(*) from public.email_log e
       where e.status = 'sent' and e.kind = 'outside_lead' and e.created_at >= $1
         and exists (select 1 from public.outside_messages m
                      where m.conversation_id = e.ref_id and m.sender = 'agent' and m.created_at > e.created_at)
    $q$ into n using v_since;
    v_replied := v_replied + coalesce(n, 0);
  end if;

  return jsonb_build_object('sent', v_sent, 'delivered', v_delivered, 'opened', v_opened,
                            'replied', v_replied, 'clicked', v_clicked);
end
$fn$;
revoke all on function public.email_lead_counts(integer) from public, anon, authenticated;

-- Admins only, checked the way admin_outside_stats() checks.
create function public.admin_email_budget()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_today date := (clock_timestamp() at time zone 'America/New_York')::date;
  st      public.email_budget_state%rowtype;
  v_used int; v_held int; v_failed int;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  select * into st from public.email_budget_state;
  select count(*) filter (where e.send_on = v_today and e.status in ('reserved', 'sent')),
         count(*) filter (where e.status = 'held'),
         count(*) filter (where e.status = 'failed' and e.updated_at >= clock_timestamp() - interval '7 days')
    into v_used, v_held, v_failed
    from public.email_log e;
  return jsonb_build_object(
    'marker', 'cuna74budget',
    'day', v_today,
    'used_today', v_used,
    'held', v_held,
    'failed_d7', v_failed,
    'limit', coalesce(st.daily_limit, 100),
    'lead_limit', coalesce(st.lead_limit, 90),
    'other_limit', coalesce(st.other_limit, 70),
    'leads', jsonb_build_object('d7', public.email_lead_counts(7), 'd30', public.email_lead_counts(30)));
end
$fn$;
revoke all on function public.admin_email_budget() from public, anon;
grant execute on function public.admin_email_budget() to authenticated;

-- ---------------------------------------------------------------------------
-- Self-check. Any failure aborts the whole transaction: nothing is applied.
-- ---------------------------------------------------------------------------
do $check$
declare n int;
begin
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
     and c.relname in ('email_log', 'email_budget_state');
  if n <> 2 then raise exception '%', format('ABORT: expected 2 new tables with RLS on; found %s', n); end if;

  select count(*) into n from information_schema.role_table_grants
   where table_schema = 'public' and table_name in ('email_log', 'email_budget_state')
     and grantee in ('anon', 'authenticated', 'PUBLIC');
  if n <> 0 then raise exception '%', 'ABORT: anon, authenticated or public holds a grant on an email table'; end if;

  select count(*) into n from pg_policies where schemaname = 'public' and tablename in ('email_log', 'email_budget_state');
  if n <> 0 then raise exception '%', 'ABORT: a policy exists on an email table; there must be none'; end if;

  -- No column that could hold an address, a subject or a body.
  select count(*) into n from information_schema.columns
   where table_schema = 'public' and table_name = 'email_log'
     and (column_name ~ '(address|email|subject|body|html|text|recipient|name)$' or column_name in ('to', 'from'));
  if n <> 0 then raise exception '%', 'ABORT: email_log has a column that could hold an address or text'; end if;

  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.prosecdef
     and p.proname in ('email_reserve', 'email_settle', 'email_event', 'email_click', 'email_held',
                       'email_attempt', 'email_lead_counts', 'admin_email_budget');
  if n <> 8 then raise exception '%', format('ABORT: expected 8 new functions; found %s', n); end if;

  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public'
     and p.proname in ('email_reserve', 'email_settle', 'email_event', 'email_click', 'email_held', 'email_attempt', 'email_lead_counts')
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  if n <> 0 then raise exception '%', 'ABORT: anon or authenticated may run a service-only email function'; end if;

  if has_function_privilege('anon', 'public.admin_email_budget()', 'execute') then
    raise exception '%', 'ABORT: anon may run admin_email_budget()';
  end if;
end
$check$;

commit;

select 'cuna74applied' as marker,
       (select count(*) from public.email_log) as email_log_rows,
       (select daily_limit from public.email_budget_state) as daily_limit;
