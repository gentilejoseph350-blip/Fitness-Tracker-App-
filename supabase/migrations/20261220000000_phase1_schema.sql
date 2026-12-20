-- =====================================================================================
-- Training Ledger — Phase 1 schema
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste this whole file → Run.
-- Run it ONCE on a fresh project. (It is also in the Supabase CLI migrations format, so
-- `supabase db push` would work later if you ever use the CLI.)
--
-- Design notes
--  * Tables do not depend on any particular training plan. A workout links to a plan
--    session by text (plan_version + plan_session_key, e.g. 'legacy-40wk' + 'w3-A'),
--    so the Phase 2 plan can be loaded without changing these tables.
--  * Every row carries user_id, and Row Level Security (RLS) only lets the logged-in
--    user read or write their own rows. The anonymous (not logged in) role gets nothing.
-- =====================================================================================

-- ---------- helper: keep updated_at current on every update ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- user_settings: one row per user ----------
create table public.user_settings (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  current_week integer not null default 1 check (current_week between 1 and 100),
  rounding_kg  numeric(4,2) not null default 2.5 check (rounding_kg > 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------- workouts: one row per logged session ----------
create table public.workouts (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_version        text not null default 'none',
  plan_session_key    text,                          -- e.g. 'w3-A'; null for an ad-hoc workout
  performed_on        date not null default current_date,
  completed           boolean not null default false,
  completed_at        timestamptz,
  notes               text not null default '',
  conditioning_format integer,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint workouts_one_per_plan_session unique (user_id, plan_version, plan_session_key)
);
create index workouts_user_idx on public.workouts (user_id);

-- ---------- sets: one row per set (main lift, accessory, or 1RM test attempt) ----------
create table public.sets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id    uuid not null references public.workouts (id) on delete cascade,
  kind          text not null check (kind in ('main', 'accessory', 'test')),
  exercise      text not null,
  segment_index integer,                             -- which prescription line (main lifts)
  set_index     integer not null check (set_index >= 0),
  weight_kg     numeric(6,2) check (weight_kg >= 0),  -- for added-load lifts: the added load
  reps          integer check (reps >= 0),
  done          boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint sets_one_per_slot unique (workout_id, kind, exercise, set_index)
);
create index sets_user_idx on public.sets (user_id);
create index sets_workout_idx on public.sets (workout_id);

-- ---------- bodyweight: one entry per day ----------
create table public.bodyweight (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_on date not null default current_date,
  weight_kg   numeric(5,2) not null check (weight_kg > 0 and weight_kg < 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint bodyweight_one_per_day unique (user_id, measured_on)
);

-- ---------- one_rep_maxes: every 1RM you save (latest per lift = current) ----------
create table public.one_rep_maxes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lift        text not null,
  kg          numeric(6,2) not null check (kg >= 0),
  source      text not null default 'manual' check (source in ('manual', 'retest', 'import')),
  recorded_at timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index one_rep_maxes_user_idx on public.one_rep_maxes (user_id);

-- ---------- updated_at triggers ----------
create trigger user_settings_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();
create trigger workouts_updated_at before update on public.workouts
  for each row execute function public.set_updated_at();
create trigger sets_updated_at before update on public.sets
  for each row execute function public.set_updated_at();
create trigger bodyweight_updated_at before update on public.bodyweight
  for each row execute function public.set_updated_at();
create trigger one_rep_maxes_updated_at before update on public.one_rep_maxes
  for each row execute function public.set_updated_at();

-- ---------- Row Level Security ----------
alter table public.user_settings enable row level security;
alter table public.workouts      enable row level security;
alter table public.sets          enable row level security;
alter table public.bodyweight    enable row level security;
alter table public.one_rep_maxes enable row level security;

-- Not-logged-in visitors get no access at all; logged-in users get normal table access,
-- which the policies below then restrict to their own rows.
revoke all on public.user_settings, public.workouts, public.sets, public.bodyweight, public.one_rep_maxes from anon;
grant select, insert, update, delete
  on public.user_settings, public.workouts, public.sets, public.bodyweight, public.one_rep_maxes
  to authenticated;

create policy "own rows" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own rows" on public.workouts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- A set must belong to you AND point at one of your own workouts.
create policy "own rows" on public.sets for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.workouts w where w.id = workout_id and w.user_id = (select auth.uid()))
  );

create policy "own rows" on public.bodyweight for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own rows" on public.one_rep_maxes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
