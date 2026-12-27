-- =====================================================================================
-- FAT2FIT — database update 3 (set notes, check-in results, settings, more plan changes)
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste this whole file → Run.
--
-- It only ADDS things, and it is safe to run more than once. Nothing you've logged is
-- changed or removed. One rule is replaced with a looser one: the list of allowed kinds of
-- plan change was fixed, and now the app can add new kinds (goal, check-ins, moved
-- sessions). Every change you've already made still fits it.
--
-- Run it after the first two files.
-- =====================================================================================

-- ---------- a note on each set ----------
alter table public.sets
  add column if not exists note text not null default '';

-- ---------- app settings (rest timer, export reminder) ----------
alter table public.user_settings
  add column if not exists prefs jsonb not null default '{}'::jsonb;

-- ---------- plan changes can also be: goal, check-ins, moved sessions ----------
alter table public.plan_changes drop constraint if exists plan_changes_kind_check;
alter table public.plan_changes add constraint plan_changes_kind_check check (kind ~ '^[a-z_]{3,40}$');

-- ---------- check_ins: results of a body scan, row, swim test or blood pressure reading ----------
-- `result` holds the numbers, e.g. {"systolic": 124, "diastolic": 78, "pulse": 61}.
-- This table is made last: the app takes it as the sign that the whole file has run.
create table if not exists public.check_ins (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_on date not null default current_date,
  kind        text not null check (kind ~ '^[a-z_]{3,40}$'),
  result      jsonb not null,
  note        text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists check_ins_user_idx on public.check_ins (user_id);

drop trigger if exists check_ins_updated_at on public.check_ins;
create trigger check_ins_updated_at before update on public.check_ins
  for each row execute function public.set_updated_at();
alter table public.check_ins enable row level security;
revoke all on public.check_ins from anon;
grant select, insert, update, delete on public.check_ins to authenticated;
drop policy if exists "own rows" on public.check_ins;
create policy "own rows" on public.check_ins for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Tell Supabase's API about the new table and columns straight away.
notify pgrst, 'reload schema';

select 'FAT2FIT stage 1 update done' as result;
