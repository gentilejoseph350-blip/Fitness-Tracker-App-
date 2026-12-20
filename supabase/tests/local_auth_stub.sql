-- ONLY for testing the migration on a plain local Postgres (NOT for Supabase, which
-- already has all of this). Mimics the parts of Supabase the migration relies on:
-- the anon/authenticated roles, auth.users, auth.uid(), and Supabase's default grants.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
-- Supabase gives both roles table access by default; RLS is what actually protects data.
alter default privileges in schema public grant all on tables to anon, authenticated;
