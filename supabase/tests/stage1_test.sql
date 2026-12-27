-- Run after fat2fit_test.sql + the stage 1 migration (run twice). Any failed check raises an exception.
\set ON_ERROR_STOP on
do $$ begin
  if (select count(*) from public.plans) <> 1 or (select count(*) from public.plan_changes) <> 1
    or (select count(*) from public.chat_messages) <> 1 or (select count(*) from public.workouts) <> 2
    or (select count(*) from public.sets) <> 1 or (select count(*) from public.bodyweight) <> 1
    then raise exception 'existing data was touched by the migration'; end if;
  if (select note from public.sets limit 1) <> '' then raise exception 'old sets should have an empty note'; end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.check_ins (id, kind, result) values ('cccccccc-0000-0000-0000-000000000001', 'blood_pressure', '{"systolic":120,"diastolic":80}');
insert into public.plan_changes (plan_id, kind, payload, effective_from) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'set_goal', '{}', '2026-01-10'), ('bbbbbbbb-0000-0000-0000-000000000001', 'move_session', '{}', '2026-01-10');
insert into public.user_settings (prefs) values ('{"rest":{"on":false}}')
  on conflict (user_id) do update set prefs = excluded.prefs;
do $$ declare w uuid; begin
  begin insert into public.check_ins (kind, result) values ('NOT ok!', '{}'); raise exception 'bad kind accepted'; exception when check_violation then null; end;
  -- deleting a session takes its sets with it, and nothing else
  insert into public.workouts (plan_version, plan_session_key) values ('plan:x', 'gone@2026-01-11') returning id into w;
  insert into public.sets (workout_id, kind, exercise, set_index, note) values (w, 'main', 'Bench', 0, 'left shoulder tight');
  delete from public.workouts where id = w;
  if (select count(*) from public.sets) <> 1 or (select count(*) from public.workouts) <> 2 then raise exception 'delete took the wrong rows'; end if;
end $$;

-- the intruder sees nothing, changes nothing, deletes nothing
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if (select count(*) from public.check_ins) <> 0 then raise exception 'LEAK: intruder sees check-ins'; end if;
  delete from public.check_ins; delete from public.workouts; delete from public.sets; delete from public.bodyweight;
  begin insert into public.check_ins (user_id, kind, result) values ('11111111-1111-1111-1111-111111111111', 'row', '{}');
    raise exception 'LEAK: intruder wrote as someone else'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.check_ins) <> 1 or (select count(*) from public.workouts) <> 2 or (select count(*) from public.bodyweight) <> 1
    then raise exception 'LEAK: intruder deleted rows'; end if;
end $$;
set role anon;
do $$ begin
  begin perform count(*) from public.check_ins; raise exception 'LEAK: anon reads check-ins'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'ALL STAGE 1 CHECKS PASSED' as result;
