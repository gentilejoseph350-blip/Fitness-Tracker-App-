-- Run after rls_test.sql + the FAT2FIT migration. Any failed check raises an exception.
\set ON_ERROR_STOP on
do $$ begin
  if (select count(*) from public.workouts) <> 1 or (select count(*) from public.sets) <> 1
    or (select count(*) from public.bodyweight) <> 1 or (select count(*) from public.one_rep_maxes) <> 1
    then raise exception 'existing data was touched by the migration'; end if;
  if (select user_id from public.app_owner) <> '11111111-1111-1111-1111-111111111111' then raise exception 'wrong owner'; end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.plans (id, name, starts_on, ends_on, doc) values ('bbbbbbbb-0000-0000-0000-000000000001', 'Test', '2026-01-01', '2026-02-01', '{}');
insert into public.plan_changes (plan_id, kind, payload, effective_from) values ('bbbbbbbb-0000-0000-0000-000000000001', 'set_exercise', '{}', '2026-01-10');
insert into public.chat_messages (role, content) values ('user', 'hello');
insert into public.workouts (plan_version, plan_session_key, minutes, effort, plan_snapshot) values ('plan:x', 'lower@2026-01-10', 50, 'grind', '{"a":1}');

-- daily limit: 60 + 30 fits under 100, a further 20 does not; settling frees the difference
do $$ declare a uuid; b uuid; begin
  a := public.chat_reserve(60, 100, 'm'); b := public.chat_reserve(30, 100, 'm');
  if a is null or b is null then raise exception 'reserve refused too early'; end if;
  if public.chat_reserve(20, 100, 'm') is not null then raise exception 'DAILY LIMIT BROKEN'; end if;
  perform public.chat_settle(a, 5, 10, 10);
  if public.chat_spent_today() <> 35 then raise exception 'settle wrong: %', public.chat_spent_today(); end if;
  perform public.chat_settle(a, 0, 0, 0);
  if public.chat_spent_today() <> 35 then raise exception 'a settled cost was changed'; end if;
  if public.chat_reserve(20, 100, 'm') is null then raise exception 'reserve refused after settle'; end if;
end $$;
-- the app cannot touch the counter or the owner directly
do $$ begin
  begin delete from public.chat_spend; raise exception 'LEAK: spend can be wiped'; exception when insufficient_privilege then null; end;
  begin perform count(*) from public.app_owner; raise exception 'LEAK: owner readable'; exception when insufficient_privilege then null; end;
end $$;

-- the intruder: sees nothing, cannot attach to Joe's plan, cannot use the chat
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if (select count(*) from public.plans) + (select count(*) from public.plan_changes) + (select count(*) from public.chat_messages) <> 0
    then raise exception 'LEAK: intruder sees new tables'; end if;
  begin insert into public.plan_changes (plan_id, kind, payload, effective_from) values ('bbbbbbbb-0000-0000-0000-000000000001', 'set_exercise', '{}', '2026-01-10');
    raise exception 'LEAK: intruder changed the plan'; exception when insufficient_privilege then null; end;
  begin perform public.chat_reserve(1, 100, 'm'); raise exception 'LEAK: intruder can use the chat'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform count(*) from public.plans; raise exception 'LEAK: anon reads plans'; exception when insufficient_privilege then null; end;
  begin perform public.chat_spent_today(); raise exception 'LEAK: anon can call chat'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'ALL FAT2FIT CHECKS PASSED' as result;
