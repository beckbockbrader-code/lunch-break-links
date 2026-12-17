-- Checks supabase.sql on a plain Postgres with Supabase's roles.
-- Run: psql -f tests/db.test.sql   (from the repo root, on an empty test database)
\set ON_ERROR_STOP on
do $$ begin
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
exception when duplicate_object then null; end $$;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
\i supabase.sql
\i supabase.sql
grant all on all tables in schema public to service_role;

set role service_role;
select record_round(current_date, 'aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', '  Alice   Smith ', '{2,3,3,3,2,3,3,3,4}', 27, '[[[1,2,3]]]', 'ip1');
select record_round(current_date, 'aaaaaaaa-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'Bob', '{3,3,3,3,3,3,3,3,4}', 27, '[[[4,5,6]]]', 'ip1');
\echo '-- second round by Alice is ignored, first one counts:'
select record_round(current_date, 'aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', 'Alice', '{1,1,1,1,1,1,1,1,1}', 27, '[]', 'ip1');
reset role;

set role anon;
select name, total, tag from scores order by total;
\set ON_ERROR_STOP off
\echo '-- these five must all fail (no access):'
select player from scores limit 1;
select shots from scores limit 1;
insert into scores (day, player, tag, name, total, par, holes, shots) values (current_date, gen_random_uuid(), gen_random_uuid(), 'x', 9, 27, '{1,1,1,1,1,1,1,1,1}', '[]');
select record_round(current_date, gen_random_uuid(), gen_random_uuid(), 'Hack', '{1,1,1,1,1,1,1,1,1}', 27, '[]', 'x');
select * from players;
\set ON_ERROR_STOP on
\echo '-- replay locked (null) for someone who has not posted today:'
select get_replay('aaaaaaaa-0000-4000-8000-000000000009', current_date, 'bbbbbbbb-0000-4000-8000-000000000002');
\echo '-- replay open for Alice:'
select get_replay('aaaaaaaa-0000-4000-8000-000000000001', current_date, 'bbbbbbbb-0000-4000-8000-000000000002');
select create_league('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', 'Accounting') as made \gset
select :'made'::json ->> 'code' as code \gset
select join_league('aaaaaaaa-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', lower(:'code'));
select league_info(:'code');
select * from league_board(:'code', current_date);
\set ON_ERROR_STOP off
\echo '-- these three must fail: stealing a tag, unknown code, empty name:'
select join_league('aaaaaaaa-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000002', :'code');
select join_league('aaaaaaaa-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000003', 'ZZZZZZ');
select create_league('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', '   ');
\set ON_ERROR_STOP on
select leave_league('aaaaaaaa-0000-4000-8000-000000000002', :'code');
\echo '-- one member left:'
select league_info(:'code');
