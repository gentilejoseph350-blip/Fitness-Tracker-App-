-- =====================================================================================
-- FAT2FIT — database update 2 (plan as data, richer logging, coach chat)
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste this whole file → Run.
--
-- It only ADDS things. No existing table, column or row is removed or changed, and it is
-- safe to run twice. Run it after the first file (20261220000000_phase1_schema.sql).
-- =====================================================================================

-- ---------- new columns on existing tables ----------
alter table public.user_settings
  add column if not exists coach_notes text not null default '';     -- injuries, kit, likes

alter table public.workouts
  add column if not exists title         text,
  add column if not exists session_type  text,
  add column if not exists plan_snapshot jsonb,   -- what was planned on the day. Plan changes never touch it.
  add column if not exists minutes       integer check (minutes between 0 and 1440),
  add column if not exists effort        text check (effort in ('easy', 'solid', 'grind'));

alter table public.sets
  add column if not exists seconds    integer check (seconds >= 0),
  add column if not exists distance_m integer check (distance_m >= 0),
  add column if not exists effort     text check (effort in ('easy', 'solid', 'grind'));

-- ---------- plans: the training plan itself, as data ----------
create table if not exists public.plans (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null,
  starts_on    date not null,
  ends_on      date not null,
  doc          jsonb not null,
  activated_at timestamptz not null default now(),   -- the most recently activated plan is the one in use
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists plans_user_idx on public.plans (user_id);

-- ---------- plan_changes: every edit to the plan, dated and undoable ----------
-- The original plan is never overwritten. The plan for a given day = the original plus
-- every change that covers that day and hasn't been undone.
create table if not exists public.plan_changes (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id        uuid not null references public.plans (id) on delete cascade,
  kind           text not null check (kind in ('set_exercise', 'add_exercise', 'remove_exercise', 'set_phase', 'set_stage')),
  payload        jsonb not null,
  effective_from date not null,
  effective_to   date,                       -- null = from then on; same day = just that day
  summary        text not null default '',
  source         text not null default 'app' check (source in ('app', 'chat')),
  undone_at      timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);
create index if not exists plan_changes_user_idx on public.plan_changes (user_id);
create index if not exists plan_changes_plan_idx on public.plan_changes (plan_id);

-- ---------- chat_messages: the conversation, plus what was proposed and what you decided ----------
create table if not exists public.chat_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role       text not null check (role in ('user', 'assistant')),
  content    text not null default '',
  actions    jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chat_messages_user_idx on public.chat_messages (user_id);

-- ---------- triggers + Row Level Security for the new tables ----------
do $$
declare t text;
begin
  foreach t in array array['plans', 'plan_changes', 'chat_messages'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
  end loop;
end $$;

create policy "own rows" on public.plans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- A change must belong to you AND point at one of your own plans.
create policy "own rows" on public.plan_changes for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.plans p where p.id = plan_id and p.user_id = (select auth.uid()))
  );

create policy "own rows" on public.chat_messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------- who may use the chat, and how much one day can cost ----------
-- Both tables are closed to the app: they can only be reached through the functions below.
create table if not exists public.app_owner (
  only_one boolean primary key default true check (only_one),
  user_id  uuid not null references auth.users (id) on delete cascade
);
create table if not exists public.chat_spend (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  day             date not null,               -- the day in London
  model           text not null,
  reserved_micros bigint not null check (reserved_micros >= 0),  -- millionths of a US dollar
  actual_micros   bigint check (actual_micros >= 0),             -- null until the reply arrives
  input_tokens    integer,
  output_tokens   integer,
  created_at      timestamptz not null default now()
);
create index if not exists chat_spend_day_idx on public.chat_spend (day);
alter table public.app_owner  enable row level security;
alter table public.chat_spend enable row level security;
revoke all on public.app_owner, public.chat_spend from anon, authenticated;

-- The owner is the account that already holds the training data.
insert into public.app_owner (user_id)
select u.id from auth.users u
order by (select count(*) from public.workouts w where w.user_id = u.id) desc, u.id
limit 1
on conflict do nothing;

create or replace function public.chat_require_owner()
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); boss uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  insert into public.app_owner (user_id) values (me) on conflict do nothing;  -- only if there is no owner yet
  select user_id into boss from public.app_owner;
  if boss is distinct from me then raise exception 'not_owner' using errcode = '42501'; end if;
  return me;
end $$;

create or replace function public.chat_spent_today()
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  perform public.chat_require_owner();
  return (select coalesce(sum(coalesce(actual_micros, reserved_micros)), 0)::bigint
          from public.chat_spend where day = (now() at time zone 'Europe/London')::date);
end $$;

-- Sets money aside BEFORE a message goes to Claude. Returns null if it would pass the
-- day's limit. The lock means two messages at once can't both squeeze under it.
create or replace function public.chat_reserve(p_micros bigint, p_cap_micros bigint, p_model text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := public.chat_require_owner(); new_id uuid;
begin
  if p_micros is null or p_micros < 0 or p_cap_micros is null then raise exception 'bad_amount'; end if;
  perform pg_advisory_xact_lock(727274);
  if public.chat_spent_today() + p_micros > p_cap_micros then return null; end if;
  insert into public.chat_spend (user_id, day, model, reserved_micros)
  values (me, (now() at time zone 'Europe/London')::date, coalesce(p_model, ''), p_micros)
  returning id into new_id;
  return new_id;
end $$;

-- Replaces the amount set aside with the real cost. If this never runs, the full amount
-- set aside keeps counting, so the limit can only be hit early, never late.
create or replace function public.chat_settle(p_id uuid, p_micros bigint, p_in integer, p_out integer)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := public.chat_require_owner();
begin
  update public.chat_spend set actual_micros = greatest(p_micros, 0), input_tokens = p_in, output_tokens = p_out
  where id = p_id and user_id = me and actual_micros is null;
end $$;

revoke all on function public.chat_require_owner(), public.chat_spent_today(),
  public.chat_reserve(bigint, bigint, text), public.chat_settle(uuid, bigint, integer, integer) from public, anon;
revoke all on function public.chat_require_owner() from authenticated;
grant execute on function public.chat_spent_today(),
  public.chat_reserve(bigint, bigint, text), public.chat_settle(uuid, bigint, integer, integer) to authenticated;

-- Tell Supabase's API about the new tables straight away.
notify pgrst, 'reload schema';

select 'FAT2FIT database update done' as result;
