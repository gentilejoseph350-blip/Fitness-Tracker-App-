-- =====================================================================================
-- FAT2FIT — database update 4 (food, progress photos, Garmin)
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste this whole file → Run.
--
-- It only ADDS things, and it is safe to run more than once. Nothing you've logged is
-- changed or removed. Run it after the first three files.
--
-- It also makes one private folder for progress photos. Private means a photo can only be
-- opened by someone signed in to your account: there is no public link to it.
-- =====================================================================================

-- ---------- foods: your own list (things you made up, scanned or chose to keep) ----------
-- The numbers are for `per_amount` of `per_unit`: 100 g, 100 ml or 1 serving.
create table if not exists public.foods (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (length(name) between 1 and 200),
  brand          text not null default '',
  barcode        text check (barcode ~ '^[0-9]{6,14}$'),
  ref            text not null default '',          -- where it came from, e.g. 'off:5000112637922' or 'uk:11-606'
  per_amount     numeric(8,2) not null default 100 check (per_amount > 0),
  per_unit       text not null default 'g' check (per_unit in ('g', 'ml', 'serving')),
  kcal           numeric(8,2) not null check (kcal between 0 and 20000),
  protein_g      numeric(7,2) check (protein_g between 0 and 5000),   -- empty = not known, never guessed
  carbs_g        numeric(7,2) check (carbs_g between 0 and 5000),
  fat_g          numeric(7,2) check (fat_g between 0 and 5000),
  serving_name   text not null default '',          -- e.g. 'slice', 'pot'
  serving_amount numeric(8,2) check (serving_amount > 0),             -- grams or ml in one serving
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists foods_user_idx on public.foods (user_id);

-- ---------- food_entries: what you ate and drank ----------
create table if not exists public.food_entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  eaten_on   date not null,
  meal       text not null check (meal ~ '^[a-z_]{3,20}$'),           -- breakfast, lunch, dinner, snacks, drinks
  name       text not null check (length(name) between 1 and 200),
  brand      text not null default '',
  amount     numeric(9,2) check (amount >= 0),
  unit       text not null default '' check (length(unit) <= 40),     -- g, ml, serving
  kcal       numeric(8,2) not null check (kcal between 0 and 20000),
  protein_g  numeric(7,2) check (protein_g between 0 and 5000),
  carbs_g    numeric(7,2) check (carbs_g between 0 and 5000),
  fat_g      numeric(7,2) check (fat_g between 0 and 5000),
  estimated  boolean not null default false,                          -- a guess from a photo or a description
  source     text not null default 'app' check (source ~ '^[a-z_]{2,20}$'),
  ref        text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists food_entries_user_day_idx on public.food_entries (user_id, eaten_on);

-- ---------- saved_meals: a few foods you log together ----------
create table if not exists public.saved_meals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (length(name) between 1 and 200),
  items      jsonb not null check (jsonb_typeof(items) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists saved_meals_user_idx on public.saved_meals (user_id);

-- ---------- progress_photos: which photo is which. The pictures sit in private storage. ----------
create table if not exists public.progress_photos (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  taken_on   date not null,
  pose       text not null check (pose ~ '^[a-z_]{3,20}$'),           -- front, side, back, other
  path       text not null,                                           -- <your user id>/<photo id>.jpg
  width      integer check (width > 0),
  height     integer check (height > 0),
  bytes      integer check (bytes > 0),
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint progress_photos_one_per_file unique (user_id, path),
  constraint progress_photos_own_folder check (path like user_id::text || '/%')
);

-- ---------- garmin_days: one row a day of what Garmin says (steps, sleep, heart rate, calories) ----------
create table if not exists public.garmin_days (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  data       jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint garmin_days_one_per_day unique (user_id, day)
);

-- ---------- garmin_activities: runs, swims, strength sessions and so on ----------
-- workout_id + link_by = 'me' is a link you set (or took off) by hand. The app works out the
-- obvious links by itself and doesn't store them.
create table if not exists public.garmin_activities (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  garmin_id  text not null check (garmin_id ~ '^[0-9]{1,20}$'),
  day        date not null,
  data       jsonb not null,
  workout_id uuid references public.workouts (id) on delete set null,
  link_by    text not null default '' check (link_by in ('', 'me')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint garmin_activities_once unique (user_id, garmin_id)
);
create index if not exists garmin_activities_workout_idx on public.garmin_activities (workout_id);

-- ---------- triggers + Row Level Security: only your account can read or write its rows ----------
do $$
declare t text;
begin
  foreach t in array array['foods', 'food_entries', 'saved_meals', 'progress_photos', 'garmin_days', 'garmin_activities'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    if t <> 'garmin_activities' then
      execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    end if;
  end loop;
end $$;

-- An activity must belong to you AND can only be linked to one of your own sessions.
create policy "own rows" on public.garmin_activities for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (workout_id is null or exists (select 1 from public.workouts w where w.id = workout_id and w.user_id = (select auth.uid())))
  );

-- ---------- the private folder for progress photos ----------
-- Each photo's path starts with your user id, and you can only touch files under your own id.
-- If this part can't run, everything above still counts and the last line says what went wrong.
select set_config('fat2fit.photos', '', false);
do $$
begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('progress-photos', 'progress-photos', false, 3145728, array['image/jpeg'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'fat2fit own progress photos') then
    create policy "fat2fit own progress photos" on storage.objects for all to authenticated
      using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
      with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
exception when others then
  perform set_config('fat2fit.photos', sqlerrm, false);
end $$;

-- Tell Supabase's API about the new tables straight away.
notify pgrst, 'reload schema';

select case when coalesce(current_setting('fat2fit.photos', true), '') = '' then 'FAT2FIT stage 2 update done'
       else 'FAT2FIT stage 2 update done, except photo storage: ' || current_setting('fat2fit.photos', true) end as result;
