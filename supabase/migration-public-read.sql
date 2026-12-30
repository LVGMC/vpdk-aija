-- ============================================================================
-- VPDK „Aija” — publiska skatīšanās, rediģē tikai administrators
-- ----------------------------------------------------------------------------
-- Palaid šo skriptu vienu reizi Supabase SQL Editor.
-- Pēc tam jaunumus, pasākumus, jubilārus, albumus un bildes var skatīties
-- bez ielogošanās. Pievienot, labot un dzēst joprojām drīkst tikai
-- administrators. Biedru telefona numuri un e-pasti paliek slēgti —
-- publiski redzami tikai vārdi, lomas un fotogrāfijas.
-- ============================================================================

-- Satura tabulas: skatīties drīkst visi, mainīt — tikai administrators
-- (insert/update/delete politikas paliek nemainīgas).
do $$
declare t text;
begin
  foreach t in array array['news','events','birthdays','albums',
                           'album_photos','notifications','settings']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select to anon, authenticated using (true)',
      t || '_select', t);
  end loop;
end $$;

-- Bildes un pielikumi: skatīties drīkst visi, augšupielādēt — tikai admins.
drop policy if exists "media_select" on storage.objects;
create policy "media_select" on storage.objects
  for select to anon, authenticated using (bucket_id = 'media');

-- Biedru publiskais skats: bez telefona, e-pasta un piezīmēm.
create or replace view public.public_members as
  select id, first_name, last_name, photo_path, joined_on, group_role, is_active
  from public.members;
grant select on public.public_members to anon, authenticated;

-- Dalības kopsavilkums bez vārdiem (cik piedalīsies / nepiedalīsies).
create or replace view public.public_attendance_counts as
  select event_id, status, count(*)::int as total
  from public.event_attendance
  group by event_id, status;
grant select on public.public_attendance_counts to anon, authenticated;

-- Dejotāju telefons un e-pasts ir izvēles lauki.
alter table public.members alter column phone drop not null;
alter table public.members alter column email drop not null;
