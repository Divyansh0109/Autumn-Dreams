-- Run once in Supabase SQL Editor. All tables are private to the server.
create table if not exists public.studio_admin_credentials (
  id integer primary key check (id = 1),
  salt text not null,
  password_hash text not null,
  changed_at bigint not null
);
create table if not exists public.studio_admin_sessions (
  token_hash text primary key,
  expires_at bigint not null
);
create index if not exists studio_admin_sessions_expiry_idx
  on public.studio_admin_sessions(expires_at);
create table if not exists public.studio_manuscript (
  id integer primary key check (id = 1),
  revision integer not null,
  scenes_json text not null,
  updated_at bigint not null
);
create table if not exists public.studio_login_limits (
  attempt_key text primary key,
  tries integer not null,
  window_start bigint not null
);

alter table public.studio_admin_credentials enable row level security;
alter table public.studio_admin_sessions enable row level security;
alter table public.studio_manuscript enable row level security;
alter table public.studio_login_limits enable row level security;

revoke all on table public.studio_admin_credentials, public.studio_admin_sessions,
  public.studio_manuscript, public.studio_login_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.studio_admin_credentials,
  public.studio_admin_sessions, public.studio_manuscript, public.studio_login_limits to service_role;

-- Atomic per-IP rate limit, also suitable for concurrent serverless invocations.
create or replace function public.studio_reserve_attempt(
  p_key text, p_now bigint, p_cutoff bigint
) returns integer language plpgsql security invoker set search_path = '' as $$
declare result integer;
begin
  insert into public.studio_login_limits as lim(attempt_key, tries, window_start)
  values (p_key, 1, p_now)
  on conflict (attempt_key) do update set
    tries = case when lim.window_start <= p_cutoff then 1 else lim.tries + 1 end,
    window_start = case when lim.window_start <= p_cutoff then excluded.window_start else lim.window_start end
  returning tries into result;
  return result;
end;
$$;

-- Avoid overwriting a newer manuscript in another admin tab.
create or replace function public.studio_save_manuscript(
  p_revision integer, p_content text, p_now bigint
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare affected integer;
begin
  if p_revision = 0 then
    insert into public.studio_manuscript(id, revision, scenes_json, updated_at)
    values (1, 1, p_content, p_now) on conflict (id) do nothing;
  else
    update public.studio_manuscript
    set revision = revision + 1, scenes_json = p_content, updated_at = p_now
    where id = 1 and revision = p_revision;
  end if;
  get diagnostics affected = row_count;
  return affected = 1;
end;
$$;

-- Password rotation and session revocation occur together.
create or replace function public.studio_rotate_password(
  p_old_hash text, p_salt text, p_hash text, p_now bigint
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare affected integer;
begin
  update public.studio_admin_credentials
  set salt = p_salt, password_hash = p_hash, changed_at = p_now
  where id = 1 and password_hash = p_old_hash;
  get diagnostics affected = row_count;
  if affected <> 1 then return false; end if;
  delete from public.studio_admin_sessions;
  return true;
end;
$$;

revoke execute on function public.studio_reserve_attempt(text,bigint,bigint),
  public.studio_save_manuscript(integer,text,bigint),
  public.studio_rotate_password(text,text,text,bigint) from public, anon, authenticated;
grant execute on function public.studio_reserve_attempt(text,bigint,bigint),
  public.studio_save_manuscript(integer,text,bigint),
  public.studio_rotate_password(text,text,text,bigint) to service_role;
