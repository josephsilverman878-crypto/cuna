-- 74-email-budget-and-tracking-rollback.sql   DO NOT RUN unless Joseph says so.
-- Removes only what 74-email-budget-and-tracking.sql created: eight
-- functions and the two tables email_log and email_budget_state. No other
-- table, row or function is touched.
-- WHAT IS LOST: the record of which emails were counted, delivered, opened
-- and clicked, and any email that is HELD for the next day at that moment.
-- A held email is not sent after this. So first set EMAIL_BUDGET_ENABLED to
-- anything but true in Vercel and redeploy, let one daily job run (it sends
-- what is held), and check /admin -> Today says "Held for tomorrow: 0".
-- The last line of this script's first block refuses to go on while an
-- email is held, unless that line is removed on purpose.
-- After this the site works exactly as before 74: the server asks for
-- email_reserve(), is told it does not exist, and sends as it always did.
begin;
do $g$
declare n int;
begin
  if to_regclass('public.email_log') is null then
    raise exception '%', 'STOP: 74 is not applied. Nothing to roll back.';
  end if;
  if to_regprocedure('public.email_reserve(text, integer, uuid, text, date, integer, integer, integer)') is null
     or (select position('cuna74budget' in p.prosrc) from pg_proc p
          where p.oid = 'public.email_reserve(text, integer, uuid, text, date, integer, integer, integer)'::regprocedure) = 0 then
    raise exception '%', 'STOP: public.email_reserve() is not the function 74-email-budget-and-tracking.sql wrote. Nothing changed.';
  end if;
  select count(*) into n from public.email_log where status = 'held';
  if n > 0 then
    raise exception '%', format('STOP: %s emails are held for the next day and would never be sent. Switch EMAIL_BUDGET_ENABLED off, let the daily job run once, then try again.', n);
  end if;
end
$g$;

drop function if exists public.admin_email_budget();
drop function if exists public.email_lead_counts(integer);
drop function if exists public.email_attempt(uuid, integer);
drop function if exists public.email_held(integer);
drop function if exists public.email_click(uuid, timestamptz);
drop function if exists public.email_event(text, text, timestamptz);
drop function if exists public.email_settle(uuid, text, text);
drop function if exists public.email_reserve(text, integer, uuid, text, date, integer, integer, integer);
drop table if exists public.email_budget_state;
drop table if exists public.email_log;
commit;

select 'cuna74rolledback' as marker,
       (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
         where s.nspname = 'public'
           and p.proname in ('email_reserve', 'email_settle', 'email_event', 'email_click', 'email_held',
                             'email_attempt', 'email_lead_counts', 'admin_email_budget')) as functions_left,
       (select count(*) from pg_tables where schemaname = 'public' and tablename in ('email_log', 'email_budget_state')) as tables_left;
