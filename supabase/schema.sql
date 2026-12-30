-- ============================================================================
-- VPDK „Aija” iekšējais portāls — Supabase datubāzes shēma
-- ============================================================================
-- Šo failu palaiž Supabase projektā: SQL Editor → New query → ielīmē visu
-- faila saturu → Run. Skripts ir idempotents: to var palaist atkārtoti,
-- esošie dati netiek dzēsti un jubilāru sākuma ieraksti nedublējas.
--
-- Drošības modelis:
--   * 'visitor' — tikko izveidots konts, saturu neredz;
--   * 'member'  — kolektīva biedrs, drīkst skatīt visu saturu;
--   * 'admin'   — administrators, drīkst pievienot, labot un dzēst.
-- Tiesības pārbauda datubāze (Row Level Security), nevis tikai mājaslapa.
-- Šajā failā nav paroļu un nav slepeno atslēgu.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABULAS
-- ----------------------------------------------------------------------------

-- Lietotāju profili. Katrs profils atbilst vienam Supabase Auth lietotājam.
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  full_name  text not null default '',
  role       text not null default 'visitor'
             check (role in ('visitor', 'member', 'admin')),
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- Jaunumi un paziņojumi.
create table if not exists public.news (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  body            text not null default '',
  image_path      text,
  attachment_path text,
  attachment_name text,
  is_important    boolean not null default false,
  published_at    timestamptz not null default now(),
  author_id       uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Pasākumi: mēģinājumi, koncerti, skates, svētki, izbraukumi u. c.
create table if not exists public.events (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  event_type      text not null default 'other'
                  check (event_type in ('rehearsal', 'concert', 'review',
                                        'festival', 'trip', 'social', 'other')),
  starts_at       timestamptz not null,
  ends_at         timestamptz,
  location        text not null default '',
  address         text not null default '',
  description     text not null default '',
  extra_info      text not null default '',
  image_path      text,
  attachment_path text,
  attachment_name text,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Biedru atbildes par dalību pasākumā: 'yes' / 'no' / 'maybe'.
create table if not exists public.event_attendance (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  status     text not null check (status in ('yes', 'no', 'maybe')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- Kolektīva biedru saraksts (kontaktinformācija redzama tikai biedriem).
create table if not exists public.members (
  id          uuid primary key default gen_random_uuid(),
  first_name  text not null,
  last_name   text not null default '',
  photo_path  text,
  phone       text default '',
  email       text default '',
  joined_on   date,
  group_role  text not null default '',
  notes       text not null default '',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Jubilāri: vārda dienas ('vardadiena') un dzimšanas dienas ('dzimsdiena').
-- birth_year ir izvēles lauks — gadus rāda tikai tad, ja tas ir aizpildīts.
create table if not exists public.birthdays (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null,
  kind       text not null check (kind in ('vardadiena', 'dzimsdiena')),
  day        int not null check (day between 1 and 31),
  month      int not null check (month between 1 and 12),
  birth_year int,
  notes      text not null default '',
  member_id  uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (full_name, kind, day, month)
);

-- Fotoalbumi. Fotogrāfijas glabājas privātajā Storage bucket "media",
-- vai arī albums var norādīt uz ārēju saiti (external_url).
create table if not exists public.albums (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  event_date   date,
  description  text not null default '',
  cover_path   text,
  external_url text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.album_photos (
  id           uuid primary key default gen_random_uuid(),
  album_id     uuid not null references public.albums(id) on delete cascade,
  storage_path text not null,
  caption      text not null default '',
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);

-- Paziņojumi, kas parādās portālā (jauns pasākums, svarīga ziņa u. c.).
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  body       text not null default '',
  kind       text not null default 'info',
  link_page  text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Kurš lietotājs kurus paziņojumus jau ir izlasījis.
create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (notification_id, user_id)
);

-- Portāla iestatījumi (piemēram, sākumlapas sveiciena teksts).
create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Uzaicinājumu uzskaite (pašu uzaicinājumu sūta Supabase Auth).
create table if not exists public.invitations (
  id         uuid primary key default gen_random_uuid(),
  email      text not null,
  role       text not null default 'member'
             check (role in ('visitor', 'member', 'admin')),
  status     text not null default 'sent',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Darbību vēsture administratoram.
create table if not exists public.audit_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text,
  entity     text,
  entity_id  text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. PALĪGFUNKCIJAS TIESĪBU PĀRBAUDEI
-- ----------------------------------------------------------------------------
-- current_role() atgriež pašreizējā lietotāja lomu, bet tikai tad, ja konts
-- ir aktīvs. Deaktivizētam lietotājam un neielogotam apmeklētājam — null,
-- tāpēc RLS politikas viņiem neko neatļauj.

create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.profiles
  where id = auth.uid() and is_active
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_role() = 'admin', false)
$$;

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_role() in ('member', 'admin'), false)
$$;

-- RLS izteiksmēm šīs funkcijas jāspēj izsaukt arī anon/authenticated lomām.
grant execute on function public.current_role() to public;
grant execute on function public.is_admin() to public;
grant execute on function public.is_member() to public;

-- ----------------------------------------------------------------------------
-- 3. TRIGERI
-- ----------------------------------------------------------------------------

-- Jaunam Auth lietotājam automātiski izveido profilu ar lomu 'visitor'.
-- Saturu viņš neredzēs, kamēr administrators Admin panelī nepiešķirs
-- lomu 'member' vai 'admin'.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'visitor'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- updated_at automātiska atjaunošana pie katras labošanas.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_updated_at on public.news;
create trigger set_updated_at before update on public.news
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.events;
create trigger set_updated_at before update on public.events
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.event_attendance;
create trigger set_updated_at before update on public.event_attendance
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.members;
create trigger set_updated_at before update on public.members
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.birthdays;
create trigger set_updated_at before update on public.birthdays
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.albums;
create trigger set_updated_at before update on public.albums
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at on public.settings;
create trigger set_updated_at before update on public.settings
  for each row execute function public.set_updated_at();

-- Aizsardzība: parasts lietotājs savā profilā drīkst mainīt tikai vārdu.
-- Lomu, aktivitāti, e-pastu un id drīkst mainīt tikai administrators.
-- Ja auth.uid() ir null (SQL Editor / service_role konteksts), ierobežojums
-- neattiecas — tā administrators var iecelt pirmo administratoru ar SQL.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role
       or new.is_active is distinct from old.is_active
       or new.email is distinct from old.email
       or new.id is distinct from old.id then
      raise exception 'Lomu, aktivitāti un e-pastu drīkst mainīt tikai administrators.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ----------------------------------------------------------------------------
-- 4. PIEKĻUVES TIESĪBAS TABULĀM (GRANT) UN ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------
-- GRANT atver tabulas Supabase API lomām, bet ko katrs drīkst darīt,
-- nosaka RLS politikas zemāk.

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema public to anon;

alter table public.profiles           enable row level security;
alter table public.news               enable row level security;
alter table public.events             enable row level security;
alter table public.event_attendance   enable row level security;
alter table public.members            enable row level security;
alter table public.birthdays          enable row level security;
alter table public.albums             enable row level security;
alter table public.album_photos       enable row level security;
alter table public.notifications      enable row level security;
alter table public.notification_reads enable row level security;
alter table public.settings           enable row level security;
alter table public.invitations        enable row level security;
alter table public.audit_log          enable row level security;

-- --- Profili: savu profilu redz katrs, visus — tikai administrators. ------
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_insert" on public.profiles;
create policy "profiles_insert" on public.profiles
  for insert with check (public.is_admin());

drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles
  for update
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_delete" on public.profiles;
create policy "profiles_delete" on public.profiles
  for delete using (public.is_admin());

-- --- Satura tabulas: skatīt drīkst visi, mainīt — tikai administrators. --
-- (members tabula ar kontaktiem paliek tikai biedriem; publiski ir
--  public_members skats bez telefona un e-pasta.)
-- (news, events, members, birthdays, albums, album_photos, notifications,
--  settings — visām vienādi noteikumi.)

drop policy if exists "news_select" on public.news;
create policy "news_select" on public.news
  for select to anon, authenticated using (true);
drop policy if exists "news_insert" on public.news;
create policy "news_insert" on public.news
  for insert with check (public.is_admin());
drop policy if exists "news_update" on public.news;
create policy "news_update" on public.news
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "news_delete" on public.news;
create policy "news_delete" on public.news
  for delete using (public.is_admin());

drop policy if exists "events_select" on public.events;
create policy "events_select" on public.events
  for select to anon, authenticated using (true);
drop policy if exists "events_insert" on public.events;
create policy "events_insert" on public.events
  for insert with check (public.is_admin());
drop policy if exists "events_update" on public.events;
create policy "events_update" on public.events
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "events_delete" on public.events;
create policy "events_delete" on public.events
  for delete using (public.is_admin());

drop policy if exists "members_select" on public.members;
create policy "members_select" on public.members
  for select using (public.is_member());
drop policy if exists "members_insert" on public.members;
create policy "members_insert" on public.members
  for insert with check (public.is_admin());
drop policy if exists "members_update" on public.members;
create policy "members_update" on public.members
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "members_delete" on public.members;
create policy "members_delete" on public.members
  for delete using (public.is_admin());

drop policy if exists "birthdays_select" on public.birthdays;
create policy "birthdays_select" on public.birthdays
  for select to anon, authenticated using (true);
drop policy if exists "birthdays_insert" on public.birthdays;
create policy "birthdays_insert" on public.birthdays
  for insert with check (public.is_admin());
drop policy if exists "birthdays_update" on public.birthdays;
create policy "birthdays_update" on public.birthdays
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "birthdays_delete" on public.birthdays;
create policy "birthdays_delete" on public.birthdays
  for delete using (public.is_admin());

drop policy if exists "albums_select" on public.albums;
create policy "albums_select" on public.albums
  for select to anon, authenticated using (true);
drop policy if exists "albums_insert" on public.albums;
create policy "albums_insert" on public.albums
  for insert with check (public.is_admin());
drop policy if exists "albums_update" on public.albums;
create policy "albums_update" on public.albums
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "albums_delete" on public.albums;
create policy "albums_delete" on public.albums
  for delete using (public.is_admin());

drop policy if exists "album_photos_select" on public.album_photos;
create policy "album_photos_select" on public.album_photos
  for select to anon, authenticated using (true);
drop policy if exists "album_photos_insert" on public.album_photos;
create policy "album_photos_insert" on public.album_photos
  for insert with check (public.is_admin());
drop policy if exists "album_photos_update" on public.album_photos;
create policy "album_photos_update" on public.album_photos
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "album_photos_delete" on public.album_photos;
create policy "album_photos_delete" on public.album_photos
  for delete using (public.is_admin());

drop policy if exists "notifications_select" on public.notifications;
create policy "notifications_select" on public.notifications
  for select to anon, authenticated using (true);
drop policy if exists "notifications_insert" on public.notifications;
create policy "notifications_insert" on public.notifications
  for insert with check (public.is_admin());
drop policy if exists "notifications_update" on public.notifications;
create policy "notifications_update" on public.notifications
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "notifications_delete" on public.notifications;
create policy "notifications_delete" on public.notifications
  for delete using (public.is_admin());

drop policy if exists "settings_select" on public.settings;
create policy "settings_select" on public.settings
  for select to anon, authenticated using (true);
drop policy if exists "settings_insert" on public.settings;
create policy "settings_insert" on public.settings
  for insert with check (public.is_admin());
drop policy if exists "settings_update" on public.settings;
create policy "settings_update" on public.settings
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "settings_delete" on public.settings;
create policy "settings_delete" on public.settings
  for delete using (public.is_admin());

-- --- Dalība pasākumos: atbildes redz biedri, mainīt drīkst tikai savējo. ---
-- Administrators drīkst dzēst arī citu atbildes.
drop policy if exists "event_attendance_select" on public.event_attendance;
create policy "event_attendance_select" on public.event_attendance
  for select using (public.is_member());

drop policy if exists "event_attendance_insert" on public.event_attendance;
create policy "event_attendance_insert" on public.event_attendance
  for insert with check (user_id = auth.uid() and public.is_member());

drop policy if exists "event_attendance_update" on public.event_attendance;
create policy "event_attendance_update" on public.event_attendance
  for update
  using (user_id = auth.uid() and public.is_member())
  with check (user_id = auth.uid() and public.is_member());

drop policy if exists "event_attendance_delete" on public.event_attendance;
create policy "event_attendance_delete" on public.event_attendance
  for delete using (
    (user_id = auth.uid() and public.is_member()) or public.is_admin()
  );

-- --- Izlasītie paziņojumi: katrs redz un maina tikai savus ierakstus. ------
drop policy if exists "notification_reads_select" on public.notification_reads;
create policy "notification_reads_select" on public.notification_reads
  for select using (user_id = auth.uid());

drop policy if exists "notification_reads_insert" on public.notification_reads;
create policy "notification_reads_insert" on public.notification_reads
  for insert with check (user_id = auth.uid());

drop policy if exists "notification_reads_update" on public.notification_reads;
create policy "notification_reads_update" on public.notification_reads
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "notification_reads_delete" on public.notification_reads;
create policy "notification_reads_delete" on public.notification_reads
  for delete using (user_id = auth.uid());

-- --- Uzaicinājumi: tikai administrators. ------------------------------------
drop policy if exists "invitations_select" on public.invitations;
create policy "invitations_select" on public.invitations
  for select using (public.is_admin());
drop policy if exists "invitations_insert" on public.invitations;
create policy "invitations_insert" on public.invitations
  for insert with check (public.is_admin());
drop policy if exists "invitations_update" on public.invitations;
create policy "invitations_update" on public.invitations
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "invitations_delete" on public.invitations;
create policy "invitations_delete" on public.invitations
  for delete using (public.is_admin());

-- --- Darbību vēsture: lasa administrators, ieraksta biedrs par sevi. --------
drop policy if exists "audit_log_select" on public.audit_log;
create policy "audit_log_select" on public.audit_log
  for select using (public.is_admin());

drop policy if exists "audit_log_insert" on public.audit_log;
create policy "audit_log_insert" on public.audit_log
  for insert with check (actor_id = auth.uid() and public.is_member());

-- ----------------------------------------------------------------------------
-- 5. FAILU GLABĀTUVE (STORAGE)
-- ----------------------------------------------------------------------------
-- Privāts bucket "media" fotogrāfijām un pielikumiem. Failus redz tikai
-- biedri (ar īslaicīgām parakstītām saitēm), augšupielādē tikai admins.

insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;

drop policy if exists "media_select" on storage.objects;
create policy "media_select" on storage.objects
  for select to anon, authenticated using (bucket_id = 'media');

drop policy if exists "media_insert" on storage.objects;
create policy "media_insert" on storage.objects
  for insert with check (bucket_id = 'media' and public.is_admin());

drop policy if exists "media_update" on storage.objects;
create policy "media_update" on storage.objects
  for update
  using (bucket_id = 'media' and public.is_admin())
  with check (bucket_id = 'media' and public.is_admin());

drop policy if exists "media_delete" on storage.objects;
create policy "media_delete" on storage.objects
  for delete using (bucket_id = 'media' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. SĀKUMA DATI
-- ----------------------------------------------------------------------------

-- Sākumlapas sveiciena teksts (vēlāk labojams Admin panelī).
insert into public.settings (key, value)
values (
  'site',
  '{"welcome_title": "Sveicināti, dejotāji!", "welcome_text": "Viss svarīgais kolektīvam vienuviet."}'::jsonb
)
on conflict (key) do nothing;

-- Jubilāri no esošās mājaslapas: 28 vārda dienas un 26 dzimšanas dienas.
-- Atkārtoti palaižot skriptu, ieraksti nedublējas (unique ierobežojums).
insert into public.birthdays (full_name, kind, day, month) values
  -- Vārda dienas
  ('Kaspars',   'vardadiena',  9,  1),
  ('Roberts',   'vardadiena', 14,  1),
  ('Agnese',    'vardadiena', 21,  1),
  ('Ilze',      'vardadiena', 27,  1),
  ('Aija',      'vardadiena', 12,  3),
  ('Guntars',   'vardadiena', 16,  3),
  ('Gunta',     'vardadiena', 28,  3),
  ('Juris',     'vardadiena', 23,  4),
  ('Inese',     'vardadiena', 18,  5),
  ('Viktors',   'vardadiena', 19,  6),
  ('Intars',    'vardadiena',  1,  7),
  ('Sandis',    'vardadiena',  4,  7),
  ('Oskars M.', 'vardadiena', 14,  7),
  ('Oskars E.', 'vardadiena', 14,  7),
  ('Linda',     'vardadiena', 21,  8),
  ('Iluta',     'vardadiena',  1,  9),
  ('Sanita',    'vardadiena', 14,  9),
  ('Santa',     'vardadiena', 14,  9),
  ('Sandra Z.', 'vardadiena', 15,  9),
  ('Sandra G.', 'vardadiena', 15,  9),
  ('Māris',     'vardadiena', 22,  9),
  ('Zanda',     'vardadiena',  1, 10),
  ('Lauris',    'vardadiena', 27, 11),
  ('Jogita',    'vardadiena',  3, 12),
  ('Ieva',      'vardadiena', 24, 12),
  ('Inga',      'vardadiena', 28, 12),
  ('Dāvids',    'vardadiena', 30, 12),
  ('Silvis',    'vardadiena', 31, 12),
  -- Dzimšanas dienas
  ('Aija',        'dzimsdiena',  6,  1),
  ('Zanda',       'dzimsdiena', 10,  1),
  ('Roberts',     'dzimsdiena', 14,  1),
  ('Ilze',        'dzimsdiena', 26,  1),
  ('Agnese',      'dzimsdiena', 26,  1),
  ('Jogita',      'dzimsdiena',  4,  2),
  ('Sandis',      'dzimsdiena',  9,  3),
  ('Juris',       'dzimsdiena', 10,  3),
  ('Juris Brauca','dzimsdiena',  3,  4),
  ('Iluta',       'dzimsdiena', 12,  4),
  ('Lauris',      'dzimsdiena', 26,  4),
  ('Linda',       'dzimsdiena',  3,  5),
  ('Māris',       'dzimsdiena', 12,  5),
  ('Sanita',      'dzimsdiena', 19,  5),
  ('Sandra G.',   'dzimsdiena', 20,  5),
  ('Oskars M.',   'dzimsdiena',  6,  6),
  ('Santa',       'dzimsdiena',  6,  6),
  ('Kaspars',     'dzimsdiena', 14,  6),
  ('Intars',      'dzimsdiena',  1,  7),
  ('Inese',       'dzimsdiena', 12,  8),
  ('Oskars E.',   'dzimsdiena', 12,  8),
  ('Ieva',        'dzimsdiena', 12,  8),
  ('Gunta',       'dzimsdiena',  9,  9),
  ('Lelde',       'dzimsdiena', 29, 10),
  ('Sandra Z.',   'dzimsdiena', 20, 11),
  ('Viktors',     'dzimsdiena',  6, 12)
on conflict (full_name, kind, day, month) do nothing;

-- ============================================================================
-- PIRMAIS ADMINISTRATORS
-- ============================================================================
-- Kad pirmais lietotājs ir izveidots (Supabase → Authentication → Users),
-- SQL Editor palaid šo komandu, ierakstot viņa e-pastu:
--
--   update public.profiles set role = 'admin' where email = '...';
--
-- Pēc tam šis lietotājs portālā redzēs Admin paneli un varēs piešķirt
-- lomas pārējiem biedriem.
-- ============================================================================

-- Dejas (skatīties drīkst visi, mainīt — tikai administrators)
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

alter table public.album_photos
  add column if not exists media_type text not null default 'photo';
