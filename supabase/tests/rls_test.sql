-- Proves Row Level Security works. Run after local_auth_stub.sql + the migration.
-- Any failed check raises an exception, so "ALL RLS CHECKS PASSED" only prints if all pass.
\set ON_ERROR_STOP on
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111', 'joe@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'intruder@example.com');

-- ---- as Joe: write one of everything ----
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.user_settings (current_week) values (3);
insert into public.workouts (id, plan_version, plan_session_key) values ('aaaaaaaa-0000-0000-0000-000000000001', 'legacy-40wk', 'w1-A');
insert into public.sets (workout_id, kind, exercise, segment_index, set_index, weight_kg, reps)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'main', 'Back Squat', 0, 0, 95, 5);
insert into public.bodyweight (weight_kg) values (82.4);
insert into public.one_rep_maxes (lift, kg) values ('squat', 150);
do $$ begin
  if (select count(*) from public.sets) <> 1 then raise exception 'Joe cannot see his own set'; end if;
  if (select user_id from public.workouts limit 1) <> '11111111-1111-1111-1111-111111111111' then raise exception 'user_id default wrong'; end if;
end $$;

-- ---- as the intruder: must see nothing and change nothing ----
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if (select count(*) from public.workouts) <> 0 then raise exception 'LEAK: intruder sees workouts'; end if;
  if (select count(*) from public.sets) <> 0 then raise exception 'LEAK: intruder sees sets'; end if;
  if (select count(*) from public.bodyweight) <> 0 then raise exception 'LEAK: intruder sees bodyweight'; end if;
  if (select count(*) from public.one_rep_maxes) <> 0 then raise exception 'LEAK: intruder sees 1RMs'; end if;
  if (select count(*) from public.user_settings) <> 0 then raise exception 'LEAK: intruder sees settings'; end if;
  update public.sets set reps = 0;
  delete from public.workouts;
end $$;
-- intruder cannot attach a set to Joe's workout
do $$ begin
  begin
    insert into public.sets (workout_id, kind, exercise, set_index) values ('aaaaaaaa-0000-0000-0000-000000000001', 'main', 'x', 9);
    raise exception 'LEAK: intruder attached a set to Joe''s workout';
  exception when insufficient_privilege then null; end;
end $$;
-- intruder cannot write rows claiming to be Joe
do $$ begin
  begin
    insert into public.bodyweight (user_id, weight_kg) values ('11111111-1111-1111-1111-111111111111', 99);
    raise exception 'LEAK: intruder wrote a row as Joe';
  exception when insufficient_privilege then null; end;
end $$;

-- ---- not logged in (anon): no access at all ----
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin
    perform count(*) from public.workouts;
    raise exception 'LEAK: anon can read workouts';
  exception when insufficient_privilege then null; end;
end $$;

-- ---- back as Joe: his data is intact ----
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if (select reps from public.sets limit 1) <> 5 then raise exception 'Joe''s set was changed by intruder'; end if;
  if (select count(*) from public.workouts) <> 1 then raise exception 'Joe''s workout was deleted by intruder'; end if;
end $$;
-- constraints: one bodyweight per day, one workout per plan session, no negative reps
do $$ begin
  begin insert into public.bodyweight (weight_kg) values (83); raise exception 'two bodyweights same day allowed';
  exception when unique_violation then null; end;
  begin insert into public.sets (workout_id, kind, exercise, set_index, reps) values ('aaaaaaaa-0000-0000-0000-000000000001', 'main', 'Back Squat', 1, -1); raise exception 'negative reps allowed';
  exception when check_violation then null; end;
end $$;
-- updated_at trigger fires
do $$ declare before timestamptz; after timestamptz; begin
  select updated_at into before from public.workouts limit 1;
  perform pg_sleep(0.01);
  update public.workouts set notes = 'felt strong';
  select updated_at into after from public.workouts limit 1;
  if after <= before then raise exception 'updated_at trigger did not fire'; end if;
end $$;
reset role;
select 'ALL RLS CHECKS PASSED' as result;
