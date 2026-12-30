-- ============================================================================
-- VPDK „Aija” — sadaļa „Dejas” un video albumos
-- Palaid šo skriptu vienu reizi Supabase SQL Editor.
-- ============================================================================

-- Deju tabula: skatīties drīkst visi, mainīt — tikai administrators.
create table if not exists public.dances (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  description   text not null default '',
  choreographer text not null default '',
  music         text not null default '',
  video_path    text,
  video_url     text not null default '',
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.dances enable row level security;
grant select on public.dances to anon;
grant select, insert, update, delete on public.dances to authenticated;

drop policy if exists "dances_select" on public.dances;
create policy "dances_select" on public.dances
  for select to anon, authenticated using (true);
drop policy if exists "dances_insert" on public.dances;
create policy "dances_insert" on public.dances
  for insert with check (public.is_admin());
drop policy if exists "dances_update" on public.dances;
create policy "dances_update" on public.dances
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "dances_delete" on public.dances;
create policy "dances_delete" on public.dances
  for delete using (public.is_admin());

-- Albumos arī video: atzīmē, vai ieraksts ir foto vai video.
alter table public.album_photos
  add column if not exists media_type text not null default 'photo';
