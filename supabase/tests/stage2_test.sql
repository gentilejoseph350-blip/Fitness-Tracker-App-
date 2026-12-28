-- Run after stage1_test.sql + the stage 2 migration (run twice). Any failed check raises an exception.
\set ON_ERROR_STOP on
do $$ begin
  if (select count(*) from public.plans) <> 1 or (select count(*) from public.plan_changes) <> 3
    or (select count(*) from public.chat_messages) <> 1 or (select count(*) from public.workouts) <> 2
    or (select count(*) from public.sets) <> 1 or (select count(*) from public.bodyweight) <> 1
    or (select count(*) from public.check_ins) <> 1
    then raise exception 'existing data was touched by the migration'; end if;
  if coalesce(current_setting('fat2fit.photos', true), '') <> '' then raise exception 'photo storage failed: %', current_setting('fat2fit.photos', true); end if;
  if (select public from storage.buckets where id = 'progress-photos') then raise exception 'the photo folder is public'; end if;
  if (select count(*) from pg_policies where schemaname = 'storage') <> 1 then raise exception 'expected exactly one photo policy'; end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.foods (id, name, barcode, kcal, protein_g) values ('dddddddd-0000-0000-0000-000000000001', 'Greek yoghurt', '5000112637922', 57, 10.3);
insert into public.food_entries (id, eaten_on, meal, name, amount, unit, kcal, protein_g) values ('dddddddd-0000-0000-0000-000000000002', '2026-01-10', 'breakfast', 'Greek yoghurt', 200, 'g', 114, 20.6);
insert into public.saved_meals (id, name, items) values ('dddddddd-0000-0000-0000-000000000003', 'Usual breakfast', '[{"name":"Greek yoghurt","kcal":114}]');
insert into public.progress_photos (id, taken_on, pose, path) values ('dddddddd-0000-0000-0000-000000000004', '2026-01-10', 'front', '11111111-1111-1111-1111-111111111111/a.jpg');
insert into public.garmin_days (id, day, data) values ('dddddddd-0000-0000-0000-000000000005', '2026-01-10', '{"steps": 9000}');
insert into public.garmin_activities (id, garmin_id, day, data) values ('dddddddd-0000-0000-0000-000000000006', '123', '2026-01-10', '{}');
insert into storage.objects (bucket_id, name) values ('progress-photos', '11111111-1111-1111-1111-111111111111/a.jpg');
do $$ declare w uuid; begin
  begin insert into public.food_entries (eaten_on, meal, name, kcal) values ('2026-01-10', 'lunch', 'Nonsense', -5); raise exception 'negative calories accepted'; exception when check_violation then null; end;
  begin insert into public.food_entries (eaten_on, meal, name, kcal) values ('2026-01-10', 'lunch', '', 5); raise exception 'nameless food accepted'; exception when check_violation then null; end;
  begin insert into public.saved_meals (name, items) values ('x', '{}'); raise exception 'a meal must be a list'; exception when check_violation then null; end;
  begin insert into public.progress_photos (taken_on, pose, path) values ('2026-01-10', 'front', '22222222-2222-2222-2222-222222222222/a.jpg'); raise exception 'photo row outside own folder'; exception when check_violation then null; end;
  begin insert into storage.objects (bucket_id, name) values ('progress-photos', '22222222-2222-2222-2222-222222222222/a.jpg'); raise exception 'LEAK: wrote into another folder'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects (bucket_id, name) values ('another-bucket', '11111111-1111-1111-1111-111111111111/a.jpg'); raise exception 'LEAK: wrote into another bucket'; exception when insufficient_privilege then null; end;
  begin insert into public.garmin_days (day, data) values ('2026-01-10', '{}'); raise exception 'two rows for one day'; exception when unique_violation then null; end;
  -- deleting a session keeps the Garmin activity and only takes the link off
  insert into public.workouts (plan_version, plan_session_key) values ('plan:x', 'linked@2026-01-10') returning id into w;
  update public.garmin_activities set workout_id = w, link_by = 'me';
  delete from public.workouts where id = w;
  if (select count(*) from public.garmin_activities where workout_id is null) <> 1 then raise exception 'activity should stay when its session goes'; end if;
end $$;

-- the intruder sees nothing, changes nothing, deletes nothing, and can't link to someone else's session
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ declare t text; n integer; begin
  foreach t in array array['public.foods', 'public.food_entries', 'public.saved_meals', 'public.progress_photos', 'public.garmin_days', 'public.garmin_activities', 'storage.objects'] loop
    execute 'select count(*) from ' || t into n;
    if n <> 0 then raise exception 'LEAK: intruder sees %', t; end if;
    execute 'delete from ' || t;
  end loop;
  begin insert into public.food_entries (user_id, eaten_on, meal, name, kcal) values ('11111111-1111-1111-1111-111111111111', '2026-01-10', 'lunch', 'x', 1);
    raise exception 'LEAK: intruder wrote as someone else'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects (bucket_id, name) values ('progress-photos', '11111111-1111-1111-1111-111111111111/b.jpg');
    raise exception 'LEAK: intruder put a file in your folder'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare w uuid; begin
  if (select count(*) from public.foods) <> 1 or (select count(*) from public.food_entries) <> 1 or (select count(*) from public.saved_meals) <> 1
    or (select count(*) from public.progress_photos) <> 1 or (select count(*) from public.garmin_days) <> 1 or (select count(*) from public.garmin_activities) <> 1
    or (select count(*) from storage.objects) <> 1 then raise exception 'LEAK: intruder deleted rows'; end if;
  select id into w from public.workouts where user_id = '11111111-1111-1111-1111-111111111111' limit 1;
  if w is null then raise exception 'expected a session to test links with'; end if;
  perform set_config('test.w', w::text, false);
end $$;
set role authenticated;
do $$ begin
  begin insert into public.garmin_activities (garmin_id, day, data, workout_id) values ('9', '2026-01-10', '{}', current_setting('test.w')::uuid);
    raise exception 'LEAK: linked to someone else''s session'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
do $$ declare t text; begin
  foreach t in array array['foods', 'food_entries', 'saved_meals', 'progress_photos', 'garmin_days', 'garmin_activities'] loop
    begin execute 'select count(*) from public.' || t; raise exception 'LEAK: anon reads %', t; exception when insufficient_privilege then null; end;
  end loop;
  if (select count(*) from storage.objects) <> 0 then raise exception 'LEAK: anon sees photos'; end if;
end $$;
reset role;
select 'ALL STAGE 2 CHECKS PASSED' as result;
