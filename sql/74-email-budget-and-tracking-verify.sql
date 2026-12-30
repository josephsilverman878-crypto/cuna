-- 74-email-budget-and-tracking-verify.sql  READ-ONLY. One JSON row. Safe
-- before or after the apply (before, 'applied' is false).
-- After the apply, expect:
--   applied true; tables 2; rls_on 2; policies 0; open_table_grants 0;
--   service_role_may_read true; service_role_may_write false;
--   functions 8; definer 8; pinned 8; is_ours true;
--   anon_may_run 0; signed_in_may_run 1 (admin_email_budget only, and it
--   checks is_admin itself); service_role_may_run 7 or 8;
--   text_columns: kind, provider_id, status and nothing else (there is no
--   column that could hold an address, a subject or a body);
--   optional_tables: true for each messaging table that is in the
--   database. A false one means its replies are not counted.
-- It calls none of the functions and reads no row of email_log except to
-- count them.
with fn as (
  select p.oid, p.proname, p.prosecdef, p.proconfig, p.prosrc
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public'
     and p.proname in ('email_reserve', 'email_settle', 'email_event', 'email_click', 'email_held',
                       'email_attempt', 'email_lead_counts', 'admin_email_budget')
), tb as (
  select c.oid, c.relname, c.relrowsecurity
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relkind = 'r' and c.relname in ('email_log', 'email_budget_state')
)
select jsonb_build_object(
  'marker', 'cuna74verify',
  'applied', (select count(*) from tb) = 2 and (select count(*) from fn) = 8,
  'tables', (select count(*) from tb),
  'rls_on', (select count(*) from tb where relrowsecurity),
  'policies', (select count(*) from pg_policies where schemaname = 'public' and tablename in ('email_log', 'email_budget_state')),
  'open_table_grants', (select count(*) from information_schema.role_table_grants
                         where table_schema = 'public' and table_name in ('email_log', 'email_budget_state')
                           and grantee in ('anon', 'authenticated', 'PUBLIC')),
  'service_role_may_read', (select bool_and(has_table_privilege('service_role', oid, 'select')) from tb),
  'service_role_may_write', (select bool_or(has_table_privilege('service_role', oid, 'insert')
                                            or has_table_privilege('service_role', oid, 'update')
                                            or has_table_privilege('service_role', oid, 'delete')) from tb),
  'functions', (select count(*) from fn),
  'definer', (select count(*) from fn where prosecdef),
  'pinned', (select count(*) from fn where coalesce(array_to_string(proconfig, ','), '') like '%search_path=public%'),
  'is_ours', (select bool_or(position('cuna74budget' in prosrc) > 0) from fn where proname = 'email_reserve'),
  'anon_may_run', (select count(*) from fn where has_function_privilege('anon', oid, 'execute')),
  'signed_in_may_run', (select count(*) from fn where has_function_privilege('authenticated', oid, 'execute')),
  'signed_in_may_run_names', (select coalesce(jsonb_agg(proname order by proname), '[]'::jsonb) from fn where has_function_privilege('authenticated', oid, 'execute')),
  'service_role_may_run', (select count(*) from fn where has_function_privilege('service_role', oid, 'execute')),
  'columns', (select coalesce(jsonb_agg(column_name order by ordinal_position), '[]'::jsonb)
                from information_schema.columns where table_schema = 'public' and table_name = 'email_log'),
  'text_columns', (select coalesce(jsonb_agg(column_name order by column_name), '[]'::jsonb)
                     from information_schema.columns
                    where table_schema = 'public' and table_name = 'email_log' and data_type in ('text', 'character varying')),
  'optional_tables', jsonb_build_object(
    'conversations', to_regclass('public.conversations') is not null,
    'conversation_messages', to_regclass('public.conversation_messages') is not null,
    'outside_messages', to_regclass('public.outside_messages') is not null),
  'email_log_rows', case when to_regclass('public.email_log') is null then null
                         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.email_log', false, true, '')))[1]::text::bigint end,
  'admins', (select count(*) from public.profiles where is_admin)
)::text as r;
