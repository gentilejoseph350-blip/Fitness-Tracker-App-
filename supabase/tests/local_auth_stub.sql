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
-- File storage, as far as the photo folder needs it: buckets, objects and the folder helper.
create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1]
$$;
grant usage on schema storage to anon, authenticated;
grant all on storage.objects, storage.buckets to anon, authenticated;
