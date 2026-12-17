-- EdgeOne Makers PostgreSQL (PostgREST-compatible) schema.
-- Run this in the project's SQL editor after the database is created and bound.
-- The server uses the secret key (service_role); no browser-facing grants are needed.

create table if not exists public.mst_runs (
  id text primary key,
  owner_id text not null,
  state jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mst_runs_owner_created_idx
  on public.mst_runs (owner_id, created_at desc);

create table if not exists public.mst_capabilities (
  id text primary key,
  label text not null,
  kind text not null default 'judge',
  protocol text not null,
  base_url text not null,
  model text not null,
  secret_encrypted jsonb not null,
  secret_hint text not null,
  timeout_ms integer not null,
  max_output_tokens integer not null,
  enabled boolean not null default true,
  updated_by text not null,
  updated_at timestamptz not null default now()
);

alter table public.mst_runs enable row level security;
alter table public.mst_capabilities enable row level security;

-- New tables have no public grants. Keep browser roles away and only permit
-- the server-side key used by the EdgeOne Cloud Functions.
revoke all on table public.mst_runs from anon, authenticated;
revoke all on table public.mst_capabilities from anon, authenticated;
grant select, insert, update, delete on table public.mst_runs to service_role;
grant select, insert, update, delete on table public.mst_capabilities to service_role;

-- Run creation is the atomic quota gate. It runs as the function owner, takes
-- transaction-scoped advisory locks, checks limits and inserts the whole run.
create or replace function public.mst_create_run(
  p_id text,
  p_owner text,
  p_state jsonb,
  p_max_active integer,
  p_daily_limit integer,
  p_active_minutes integer,
  p_max_global integer
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  active_own integer;
  daily_own integer;
  active_global integer;
begin
  perform pg_advisory_xact_lock(hashtext('mst-owner:' || p_owner));
  perform pg_advisory_xact_lock(hashtext('mst-global'));

  select count(*) into active_own
    from public.mst_runs
   where owner_id = p_owner
     and state->>'status' in ('pending', 'running')
     and updated_at > now() - (p_active_minutes * interval '1 minute');

  if active_own >= p_max_active then
    raise exception 'MST_ACTIVE_LIMIT';
  end if;

  select count(*) into daily_own
    from public.mst_runs
   where owner_id = p_owner
     and created_at > now() - interval '24 hours';

  if daily_own >= p_daily_limit then
    raise exception 'MST_DAILY_LIMIT';
  end if;

  select count(*) into active_global
    from public.mst_runs
   where state->>'status' in ('pending', 'running')
     and updated_at > now() - (p_active_minutes * interval '1 minute');

  if active_global >= p_max_global then
    raise exception 'MST_GLOBAL_LIMIT';
  end if;

  insert into public.mst_runs (id, owner_id, state, version, created_at, updated_at)
  values (p_id, p_owner, p_state, 1, now(), now());
end
$$;

revoke all on function public.mst_create_run(
  text, text, jsonb, integer, integer, integer, integer
) from public;

grant execute on function public.mst_create_run(
  text, text, jsonb, integer, integer, integer, integer
) to service_role;
