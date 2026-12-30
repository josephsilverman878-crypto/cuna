-- 74-email-budget-and-tracking-test.sql
-- Role simulation for 74-email-budget-and-tracking.sql. Makes the same
-- change inside ONE transaction, tries it as anon, a signed-in person,
-- service_role, an admin and postgres, and ENDS IN ROLLBACK (the report is
-- raised as an error, which also rolls everything back). Nothing is kept
-- and no email is sent.
-- Run in a NEW Supabase SQL editor tab, BEFORE the apply (it stops if 74 is
-- already there). Read the report in the error message: every line PASS.
-- No account is created or changed: the signed-in person is an id that
-- belongs to nobody, and the admin is the admin account that already
-- exists (it is only named in the session, never written to).
-- LIMITS OF THIS METHOD: it proves what each role can do under RLS and
-- grants, and that the counting, holding and tracking rules hold inside the
-- database. It does not prove what the live app does through PostgREST, it
-- does not run the daily job, and it sends no email.
begin;

create function pg_temp.probe(n int, role text, name text, q text, expected text)
returns void language plpgsql as $p$
declare got text; line text;
begin
  begin
    execute q into got;
  exception when others then
    got := 'ERR ' || sqlstate;
  end;
  line := format('%s %s [%s] %s | got=%s expected=%s',
                 case when got is not distinct from expected then 'PASS' else 'FAIL' end,
                 n, role, name, left(coalesce(got, 'NULL'), 300), expected);
  perform set_config('cuna.t74', coalesce(current_setting('cuna.t74', true), '') || line || E'\n', true);
end
$p$;
grant execute on function pg_temp.probe(int, text, text, text, text) to anon, authenticated, service_role;

select set_config('cuna.t74', '', true);
select set_config('cuna.admin', coalesce((select id::text from public.profiles where is_admin order by created_at limit 1), ''), true);
select set_config('cuna.tables_before', (select count(*)::text from pg_tables where schemaname = 'public'), true);
select set_config('cuna.functions_before', (select count(*)::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public'), true);
select set_config('cuna.policies_before', (select count(*)::text from pg_policies where schemaname = 'public'), true);
select set_config('cuna.users_before', (select count(*)::text from auth.users), true);
select set_config('cuna.profiles_before', (select count(*)::text from public.profiles), true);
do $g$
begin
  if current_setting('cuna.admin') = '' then raise exception '%', 'STOP: no admin account found; the admin checks cannot run.'; end if;
end
$g$;

-- ============================================================================
-- THE CHANGE (identical to 74-email-budget-and-tracking.sql)
-- ============================================================================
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

-- ============================================================================
-- THE CHECKS
-- The limits used below are small on purpose: 6 a day, 5 of them for leads,
-- replies and codes, 2 for everything else.
-- ============================================================================

-- ---- anon: nothing
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

select pg_temp.probe(1, 'anon', 'cannot_read_email_log',
  $q$select count(*)::text from public.email_log$q$, 'ERR 42501');
select pg_temp.probe(2, 'anon', 'cannot_read_the_limits',
  $q$select count(*)::text from public.email_budget_state$q$, 'ERR 42501');
select pg_temp.probe(3, 'anon', 'cannot_reserve',
  $q$select public.email_reserve('digest', 3, null)::text$q$, 'ERR 42501');
select pg_temp.probe(4, 'anon', 'cannot_record_an_event',
  $q$select public.email_event('re_x', 'opened')::text$q$, 'ERR 42501');
select pg_temp.probe(5, 'anon', 'cannot_record_a_click',
  $q$select public.email_click('00000000-0000-4000-8000-000000007413')::text$q$, 'ERR 42501');
select pg_temp.probe(6, 'anon', 'cannot_run_the_admin_numbers',
  $q$select public.admin_email_budget()::text$q$, 'ERR 42501');

-- ---- a signed-in person who is not an admin: nothing
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000007401","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000007401', true);
set local role authenticated;

select pg_temp.probe(10, 'signed_in', 'cannot_read_email_log',
  $q$select count(*)::text from public.email_log$q$, 'ERR 42501');
select pg_temp.probe(11, 'signed_in', 'cannot_reserve',
  $q$select public.email_reserve('digest', 3, null)::text$q$, 'ERR 42501');
select pg_temp.probe(12, 'signed_in', 'cannot_settle',
  $q$select public.email_settle(null, 'cancelled', 're_x')::text$q$, 'ERR 42501');
select pg_temp.probe(13, 'signed_in', 'cannot_list_held',
  $q$select public.email_held(10)::text$q$, 'ERR 42501');
select pg_temp.probe(14, 'signed_in', 'cannot_run_the_counts_directly',
  $q$select public.email_lead_counts(7)::text$q$, 'ERR 42501');
select pg_temp.probe(15, 'signed_in', 'admin_numbers_say_admins_only',
  $q$select public.admin_email_budget()::text$q$, 'ERR 42501');

-- ---- service_role: the rules
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role service_role;

select pg_temp.probe(20, 'service_role', 'first_other_email_is_sent',
  $q$select public.email_reserve('digest', 3, '00000000-0000-4000-8000-0000000074a1', 'hold', null, 6, 5, 2)->>'decision'$q$, 'send');
select pg_temp.probe(21, 'service_role', 'second_other_email_is_sent',
  $q$select public.email_reserve('freshness', 3, '00000000-0000-4000-8000-0000000074a2', 'hold', null, 6, 5, 2)->>'decision'$q$, 'send');
select pg_temp.probe(22, 'service_role', 'third_other_email_is_held_at_the_other_limit',
  $q$select public.email_reserve('digest', 3, '00000000-0000-4000-8000-0000000074a3', 'hold', null, 6, 5, 2)->>'decision'$q$, 'held');
select pg_temp.probe(23, 'service_role', 'asked_again_it_is_still_held',
  $q$select public.email_reserve('digest', 3, '00000000-0000-4000-8000-0000000074a3', 'hold', null, 6, 5, 2)->>'decision'$q$, 'held');
select pg_temp.probe(24, 'service_role', 'and_there_is_one_held_row_for_it_not_two',
  $q$select count(*)::text from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074a3' and status = 'held'$q$, '1');
select pg_temp.probe(25, 'service_role', 'a_held_row_is_for_the_next_new_york_day',
  $q$select (send_on - (clock_timestamp() at time zone 'America/New_York')::date)::text from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074a3'$q$, '1');
select pg_temp.probe(26, 'service_role', 'a_lead_still_goes_after_the_other_limit',
  $q$select public.email_reserve('message_lead', 1, '00000000-0000-4000-8000-0000000074b1', 'hold', null, 6, 5, 2)->>'decision'$q$, 'send');
select pg_temp.probe(27, 'service_role', 'a_second_lead_goes',
  $q$select public.email_reserve('inquiry_lead', 1, '00000000-0000-4000-8000-0000000074b2', 'hold', null, 6, 5, 2)->>'decision'$q$, 'send');
select pg_temp.probe(28, 'service_role', 'a_third_lead_goes',
  $q$select public.email_reserve('outside_lead', 1, '00000000-0000-4000-8000-0000000074b3', 'hold', null, 6, 5, 2)->>'decision'$q$, 'send');
select pg_temp.probe(29, 'service_role', 'a_lead_past_the_lead_limit_is_held',
  $q$select public.email_reserve('inquiry_lead', 1, '00000000-0000-4000-8000-0000000074b4', 'hold', null, 6, 5, 2)->>'decision'$q$, 'held');
select pg_temp.probe(30, 'service_role', 'a_code_past_the_limit_is_refused_not_held',
  $q$select public.email_reserve('verify_code', 2, null, 'refuse', null, 6, 5, 2)->>'decision'$q$, 'full');
select pg_temp.probe(31, 'service_role', 'and_no_row_is_kept_for_the_code',
  $q$select count(*)::text from public.email_log where kind = 'verify_code'$q$, '0');
select pg_temp.probe(32, 'service_role', 'count_mode_is_never_refused',
  $q$select public.email_reserve('note', 3, null, 'count', null, 6, 5, 2)->>'decision'$q$, 'send');
select pg_temp.probe(33, 'service_role', 'six_places_of_today_are_taken',
  $q$select count(*)::text from public.email_log where send_on = (clock_timestamp() at time zone 'America/New_York')::date and status in ('reserved', 'sent')$q$, '6');
select pg_temp.probe(34, 'service_role', 'the_limits_in_use_are_remembered',
  $q$select daily_limit || '/' || lead_limit || '/' || other_limit from public.email_budget_state$q$, '6/5/2');

select pg_temp.probe(40, 'service_role', 'settle_sent_keeps_the_provider_id',
  $q$select public.email_settle((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074b1'), 'sent', 're_Abc-123_x')::text$q$, 'true');
select pg_temp.probe(41, 'service_role', 'settle_sent_a_second_lead',
  $q$select public.email_settle((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074b2'), 'sent', 'someone@example.com')::text$q$, 'true');
select pg_temp.probe(42, 'service_role', 'an_address_handed_in_as_the_id_is_not_kept',
  $q$select (provider_id is null)::text from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074b2'$q$, 'true');
select pg_temp.probe(43, 'service_role', 'settle_sent_the_outside_lead',
  $q$select public.email_settle((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074b3'), 'sent', 're_out1')::text$q$, 'true');
select pg_temp.probe(44, 'service_role', 'a_refused_email_is_marked_failed',
  $q$select public.email_settle((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074a2'), 'failed')::text$q$, 'true');
select pg_temp.probe(45, 'service_role', 'and_gives_its_place_back',
  $q$select count(*)::text from public.email_log where send_on = (clock_timestamp() at time zone 'America/New_York')::date and status in ('reserved', 'sent')$q$, '5');
select pg_temp.probe(46, 'service_role', 'settle_of_an_unknown_id_is_false',
  $q$select public.email_settle('00000000-0000-4000-8000-0000000074ff', 'sent', 're_none')::text$q$, 'false');
select pg_temp.probe(47, 'service_role', 'settle_refuses_a_made_up_status',
  $q$select public.email_settle((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074b1'), 'opened')::text$q$, 'ERR 22023');
select pg_temp.probe(48, 'service_role', 'a_sent_email_cannot_be_turned_into_failed',
  $q$select public.email_settle((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074b1'), 'failed')::text$q$, 'false');

select pg_temp.probe(50, 'service_role', 'delivered_is_recorded',
  $q$select public.email_event('re_Abc-123_x', 'delivered', clock_timestamp())::text$q$, 'true');
select pg_temp.probe(51, 'service_role', 'opened_is_recorded',
  $q$select public.email_event('re_Abc-123_x', 'opened', clock_timestamp())::text$q$, 'true');
select pg_temp.probe(52, 'service_role', 'both_times_are_on_the_row',
  $q$select (delivered_at is not null and opened_at is not null)::text from public.email_log where provider_id = 're_Abc-123_x'$q$, 'true');
select pg_temp.probe(53, 'service_role', 'an_event_for_an_unknown_email_is_false',
  $q$select public.email_event('re_nope', 'opened')::text$q$, 'false');
select pg_temp.probe(54, 'service_role', 'an_unknown_kind_of_event_is_false',
  $q$select public.email_event('re_Abc-123_x', 'clicked')::text$q$, 'false');
select pg_temp.probe(55, 'service_role', 'an_address_as_the_id_matches_nothing',
  $q$select public.email_event('someone@example.com', 'opened')::text$q$, 'false');
select pg_temp.probe(56, 'service_role', 'a_click_marks_the_outside_lead',
  $q$select public.email_click('00000000-0000-4000-8000-0000000074b3')::text$q$, 'true');
select pg_temp.probe(57, 'service_role', 'a_second_click_changes_nothing',
  $q$select public.email_click('00000000-0000-4000-8000-0000000074b3')::text$q$, 'false');
select pg_temp.probe(58, 'service_role', 'a_click_for_a_message_lead_is_not_counted',
  $q$select public.email_click('00000000-0000-4000-8000-0000000074b1')::text$q$, 'false');

select pg_temp.probe(60, 'service_role', 'an_email_scheduled_for_tomorrow_counts_tomorrow',
  $q$select (r->>'decision') || '/' || ((r->>'send_on')::date - (clock_timestamp() at time zone 'America/New_York')::date)::text from (select public.email_reserve('message_reply', 2, '00000000-0000-4000-8000-0000000074c1', 'hold', (clock_timestamp() at time zone 'America/New_York')::date + 1, 6, 5, 2) as r) x$q$, 'send/1');
select pg_temp.probe(61, 'service_role', 'it_is_handed_to_the_provider',
  $q$select public.email_settle((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074c1'), 'sent', 're_sched1')::text$q$, 'true');
select pg_temp.probe(62, 'service_role', 'withdrawn_later_it_is_found_by_the_provider_id',
  $q$select public.email_settle(null, 'cancelled', 're_sched1')::text$q$, 'true');
select pg_temp.probe(63, 'service_role', 'and_its_place_is_free_again',
  $q$select status from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074c1'$q$, 'cancelled');
select pg_temp.probe(64, 'service_role', 'a_day_in_the_past_counts_as_today',
  $q$select ((public.email_reserve('note', 3, null, 'count', date '2020-01-01', 6, 5, 2)->>'send_on')::date - (clock_timestamp() at time zone 'America/New_York')::date)::text$q$, '0');

select pg_temp.probe(70, 'service_role', 'nothing_held_is_due_today',
  $q$select jsonb_array_length(public.email_held(50))::text$q$, '0');
select pg_temp.probe(71, 'service_role', 'the_service_role_cannot_write_the_table_directly',
  $q$with x as (insert into public.email_log (kind, priority, status, send_on) values ('digest', 3, 'sent', current_date) returning 1) select count(*)::text from x$q$, 'ERR 42501');
select pg_temp.probe(72, 'service_role', 'nor_change_a_row_directly',
  $q$with x as (update public.email_log set status = 'sent' where status = 'held' returning 1) select count(*)::text from x$q$, 'ERR 42501');
select pg_temp.probe(73, 'service_role', 'a_kind_that_is_not_a_plain_word_is_refused',
  $q$select public.email_reserve('to someone@example.com', 3, null)::text$q$, 'ERR 22023');
select pg_temp.probe(74, 'service_role', 'a_priority_out_of_range_is_refused',
  $q$select public.email_reserve('digest', 4, null)::text$q$, 'ERR 22023');
select pg_temp.probe(75, 'service_role', 'a_mode_that_does_not_exist_is_refused',
  $q$select public.email_reserve('digest', 3, null, 'drop')::text$q$, 'ERR 22023');

-- The next day: as postgres, the held rows are moved to today, which is what
-- midnight in New York does.
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
update public.email_log set send_on = (clock_timestamp() at time zone 'America/New_York')::date where status = 'held';

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select pg_temp.probe(80, 'service_role', 'the_next_day_both_held_emails_are_due',
  $q$select jsonb_array_length(public.email_held(50))::text$q$, '2');
select pg_temp.probe(81, 'service_role', 'the_lead_is_first',
  $q$select public.email_held(50)->0->>'kind'$q$, 'inquiry_lead');
select pg_temp.probe(82, 'service_role', 'the_list_holds_ids_and_kinds_only',
  $q$select (select string_agg(k, ',' order by k) from jsonb_object_keys(public.email_held(50)->0) k)$q$, 'attempts,id,kind,priority,ref');
select pg_temp.probe(83, 'service_role', 'a_failed_try_leaves_it_held',
  $q$select public.email_attempt((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074a3'), 2)$q$, 'held');
select pg_temp.probe(84, 'service_role', 'the_last_try_marks_it_failed_where_it_is_counted',
  $q$select public.email_attempt((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074a3'), 2)$q$, 'failed');
select pg_temp.probe(85, 'service_role', 'a_held_email_that_went_out_is_closed',
  $q$select public.email_settle((select id from public.email_log where ref_id = '00000000-0000-4000-8000-0000000074b4'), 'cancelled')::text$q$, 'true');
select pg_temp.probe(86, 'service_role', 'then_nothing_is_held',
  $q$select count(*)::text from public.email_log where status = 'held'$q$, '0');

-- ---- the admin: counts only
reset role;
select set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', current_setting('cuna.admin')), true);
select set_config('request.jwt.claim.sub', current_setting('cuna.admin'), true);
set local role authenticated;

select pg_temp.probe(90, 'admin', 'the_numbers_answer',
  $q$select public.admin_email_budget()->>'marker'$q$, 'cuna74budget');
select pg_temp.probe(91, 'admin', 'emails_today_and_the_limit',
  $q$select (public.admin_email_budget()->>'used_today') || ' of ' || (public.admin_email_budget()->>'limit')$q$, '6 of 6');
select pg_temp.probe(92, 'admin', 'held_and_failed',
  $q$select (public.admin_email_budget()->>'held') || '/' || (public.admin_email_budget()->>'failed_d7')$q$, '0/2');
select pg_temp.probe(93, 'admin', 'lead_emails_sent_delivered_opened_replied_clicked',
  $q$select (x->>'sent') || '/' || (x->>'delivered') || '/' || (x->>'opened') || '/' || (x->>'replied') || '/' || (x->>'clicked') from (select public.admin_email_budget()->'leads'->'d7' as x) y$q$, '3/1/1/0/1');
select pg_temp.probe(94, 'admin', 'the_30_day_numbers_are_there_too',
  $q$select public.admin_email_budget()->'leads'->'d30'->>'sent'$q$, '3');
select pg_temp.probe(95, 'admin', 'the_answer_holds_no_address',
  $q$select position('@' in public.admin_email_budget()::text)::text$q$, '0');
select pg_temp.probe(96, 'admin', 'an_admin_cannot_read_the_table_directly',
  $q$select count(*)::text from public.email_log$q$, 'ERR 42501');
select pg_temp.probe(97, 'admin', 'an_admin_cannot_reserve',
  $q$select public.email_reserve('digest', 3, null)::text$q$, 'ERR 42501');

-- ---- as postgres again: nothing else changed
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);

select pg_temp.probe(100, 'postgres', 'two_tables_added',
  $q$select (count(*) - current_setting('cuna.tables_before')::int)::text from pg_tables where schemaname = 'public'$q$, '2');
select pg_temp.probe(101, 'postgres', 'eight_functions_added',
  $q$select (count(*) - current_setting('cuna.functions_before')::int)::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public'$q$, '8');
select pg_temp.probe(102, 'postgres', 'no_policy_added_or_removed',
  $q$select (count(*) - current_setting('cuna.policies_before')::int)::text from pg_policies where schemaname = 'public'$q$, '0');
select pg_temp.probe(103, 'postgres', 'no_account_added_or_removed',
  $q$select (count(*) - current_setting('cuna.users_before')::int)::text from auth.users$q$, '0');
select pg_temp.probe(104, 'postgres', 'no_profile_added_or_removed',
  $q$select (count(*) - current_setting('cuna.profiles_before')::int)::text from public.profiles$q$, '0');
select pg_temp.probe(105, 'postgres', 'email_log_has_no_column_for_an_address_or_text',
  $q$select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'public' and table_name = 'email_log'$q$,
  'id,kind,priority,ref_id,status,send_on,provider_id,attempts,delivered_at,opened_at,clicked_at,created_at,updated_at');

do $report$
declare r text := current_setting('cuna.t74'); c int; f int;
begin
  c := (length(r) - length(replace(r, E'\n', '')));
  f := (length(r) - length(replace(r, 'FAIL ', ''))) / 5;
  raise exception '%', format('74-email-budget-and-tracking-test: %s lines, %s FAIL. ROLLED BACK.%s%s', c, f, E'\n', r);
end
$report$;
rollback;
