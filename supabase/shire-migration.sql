-- Shire upgrade: run once in the EXISTING project's SQL Editor.
-- Adds new tables only. Existing scenes, passwords, sessions and settings remain intact.
begin;
create table if not exists public.shire_comments (
  id uuid primary key,
  scene_id text not null check (scene_id ~ '^[-A-Za-z0-9_]{1,100}$'),
  name text not null check (char_length(name) between 1 and 60),
  body text not null check (char_length(body) between 1 and 1500),
  created_at bigint not null,
  approved boolean not null default false
);
create index if not exists shire_comments_scene_idx
  on public.shire_comments(scene_id, approved, created_at desc);
create table if not exists public.shire_covers (
  scene_id text primary key check (scene_id ~ '^[-A-Za-z0-9_]{1,100}$'),
  jpeg_base64 text not null check (char_length(jpeg_base64) <= 740000),
  updated_at bigint not null
);
alter table public.shire_comments enable row level security;
alter table public.shire_covers enable row level security;
revoke all on table public.shire_comments, public.shire_covers from public, anon, authenticated;
grant select, insert, update, delete on table public.shire_comments, public.shire_covers to service_role;
commit;
