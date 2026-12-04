-- SupermarketMate: erstes Datenmodell
-- Alles gehört einem Haushalt; Zugriff nur für dessen Mitglieder (Row-Level-Security).

-- ---------------------------------------------------------------------------
-- Hilfsschema (nicht über die API erreichbar)
-- ---------------------------------------------------------------------------
create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Haushalte und Mitglieder
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);

-- Einladungscode zum Beitritt; mehrfach nutzbar bis zum Ablauf.
create table public.household_invites (
  code text primary key default encode(extensions.gen_random_bytes(6), 'hex'),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index household_invites_household_idx on public.household_invites (household_id);

create function private.is_household_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = (select auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------
-- Kategorien (global, fest vorgegeben; default_rank = generische Laufreihenfolge)
-- ---------------------------------------------------------------------------
create table public.categories (
  id text primary key,
  name text not null,
  default_rank integer not null unique
);

insert into public.categories (id, name, default_rank) values
  ('obst_gemuese',   'Obst & Gemüse',                 10),
  ('backwaren',      'Brot & Backwaren',              20),
  ('fleisch_fisch',  'Fleisch, Wurst & Fisch',        30),
  ('kuehlregal',     'Milchprodukte, Käse & Eier',    40),
  ('grundnahrung',   'Nudeln, Reis & Konserven',      50),
  ('backzutaten',    'Backen & Gewürze',              60),
  ('fruehstueck',    'Frühstück, Kaffee & Tee',       70),
  ('suesses_snacks', 'Süßes & Snacks',                80),
  ('tiefkuehl',      'Tiefkühl',                      90),
  ('getraenke',      'Getränke',                     100),
  ('drogerie',       'Drogerie & Hygiene',           110),
  ('haushalt',       'Haushalt & Reinigung',         120),
  ('tierbedarf',     'Tierbedarf',                   130),
  ('sonstiges',      'Sonstiges',                    999);

-- ---------------------------------------------------------------------------
-- Artikel, Märkte, Liste
-- ---------------------------------------------------------------------------
create table public.items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  name_normalized text generated always as (lower(trim(name))) stored,
  category_id text not null default 'sonstiges' references public.categories (id),
  created_at timestamptz not null default now(),
  unique (household_id, name_normalized),
  unique (id, household_id)
);
create index items_category_idx on public.items (category_id);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  chain text,              -- z. B. 'Aldi Süd' (aus OSM brand)
  osm_id text,             -- z. B. 'node/123456'
  lat double precision,
  lon double precision,
  created_at timestamptz not null default now(),
  unique (household_id, osm_id),
  unique (id, household_id)
);
create index stores_chain_idx on public.stores (household_id, chain);

create type public.entry_status as enum ('open', 'in_cart', 'not_found');

create table public.list_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  item_id uuid not null,
  quantity text,
  note text,
  status public.entry_status not null default 'open',
  added_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  checked_by uuid references auth.users (id) on delete set null,
  foreign key (item_id, household_id) references public.items (id, household_id) on delete cascade
);
create index list_entries_household_idx on public.list_entries (household_id, status);
create index list_entries_item_idx on public.list_entries (item_id, household_id);
create index list_entries_added_by_idx on public.list_entries (added_by);
create index list_entries_checked_by_idx on public.list_entries (checked_by);

-- ---------------------------------------------------------------------------
-- Einkäufe (Rohdaten zum Lernen)
-- ---------------------------------------------------------------------------
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  store_id uuid,
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (id, household_id),
  foreign key (store_id, household_id) references public.stores (id, household_id) on delete cascade
);
create index trips_store_idx on public.trips (store_id, household_id);
create index trips_household_idx on public.trips (household_id);
create index trips_user_idx on public.trips (user_id);

create type public.trip_event_kind as enum ('checked', 'unchecked', 'not_found');

create table public.trip_events (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  trip_id uuid not null,
  item_id uuid not null,
  kind public.trip_event_kind not null,
  at timestamptz not null default now(),
  foreign key (trip_id, household_id) references public.trips (id, household_id) on delete cascade,
  foreign key (item_id, household_id) references public.items (id, household_id) on delete cascade
);
create index trip_events_trip_idx on public.trip_events (trip_id, household_id);
create index trip_events_item_idx on public.trip_events (item_id, household_id);
create index trip_events_household_idx on public.trip_events (household_id);

-- ---------------------------------------------------------------------------
-- Sortiermodell je Markt (vom Client aus den Einkäufen berechnet)
-- position: 0 = Eingang … 1 = Kasse; weight: Konfidenz
-- ---------------------------------------------------------------------------
create table public.item_positions (
  household_id uuid not null references public.households (id) on delete cascade,
  store_id uuid not null,
  item_id uuid not null,
  position real not null check (position between 0 and 1),
  weight real not null default 0 check (weight >= 0),
  updated_at timestamptz not null default now(),
  primary key (store_id, item_id),
  foreign key (store_id, household_id) references public.stores (id, household_id) on delete cascade,
  foreign key (item_id, household_id) references public.items (id, household_id) on delete cascade
);
create index item_positions_store_hh_idx on public.item_positions (store_id, household_id);
create index item_positions_item_idx on public.item_positions (item_id, household_id);
create index item_positions_household_idx on public.item_positions (household_id);

create table public.category_positions (
  household_id uuid not null references public.households (id) on delete cascade,
  store_id uuid not null,
  category_id text not null references public.categories (id),
  position real not null check (position between 0 and 1),
  weight real not null default 0 check (weight >= 0),
  updated_at timestamptz not null default now(),
  primary key (store_id, category_id),
  foreign key (store_id, household_id) references public.stores (id, household_id) on delete cascade
);
create index category_positions_store_hh_idx on public.category_positions (store_id, household_id);
create index category_positions_category_idx on public.category_positions (category_id);
create index category_positions_household_idx on public.category_positions (household_id);

-- ---------------------------------------------------------------------------
-- Row-Level-Security
-- ---------------------------------------------------------------------------
alter table public.households          enable row level security;
alter table public.household_members   enable row level security;
alter table public.household_invites   enable row level security;
alter table public.categories          enable row level security;
alter table public.items               enable row level security;
alter table public.stores              enable row level security;
alter table public.list_entries        enable row level security;
alter table public.trips               enable row level security;
alter table public.trip_events         enable row level security;
alter table public.item_positions      enable row level security;
alter table public.category_positions  enable row level security;

create policy "Kategorien lesen" on public.categories
  for select to authenticated using (true);

create policy "Mitglieder sehen ihren Haushalt" on public.households
  for select to authenticated using (private.is_household_member(id));
create policy "Mitglieder benennen ihren Haushalt um" on public.households
  for update to authenticated
  using (private.is_household_member(id)) with check (private.is_household_member(id));

create policy "Mitglieder sehen Mitglieder" on public.household_members
  for select to authenticated using (private.is_household_member(household_id));
create policy "Eigenen Anzeigenamen ändern" on public.household_members
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Haushalt verlassen" on public.household_members
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Mitglieder verwalten Einladungen" on public.household_invites
  for all to authenticated
  using (private.is_household_member(household_id))
  with check (private.is_household_member(household_id));

-- Gleiche Regel für alle Haushaltsdaten
do $$
declare t text;
begin
  foreach t in array array['items', 'stores', 'list_entries', 'trips', 'trip_events', 'item_positions', 'category_positions']
  loop
    execute format(
      'create policy "Mitglieder verwalten Haushaltsdaten" on public.%I for all to authenticated
         using (private.is_household_member(household_id))
         with check (private.is_household_member(household_id))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- RPCs: Haushalt anlegen und beitreten
-- ---------------------------------------------------------------------------
create function public.create_household(household_name text, member_name text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  hid uuid;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  insert into public.households (name) values (household_name) returning id into hid;
  insert into public.household_members (household_id, user_id, display_name) values (hid, uid, member_name);
  return hid;
end;
$$;

create function public.join_household(invite_code text, member_name text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  hid uuid;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  select i.household_id into hid
    from public.household_invites i
   where i.code = invite_code and i.expires_at > now();
  if hid is null then
    raise exception 'invalid or expired invite';
  end if;
  insert into public.household_members (household_id, user_id, display_name)
  values (hid, uid, member_name)
  on conflict (household_id, user_id) do nothing;
  return hid;
end;
$$;

revoke execute on function public.create_household(text, text) from public, anon;
revoke execute on function public.join_household(text, text) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
revoke execute on function private.is_household_member(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_household_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: Live-Abgleich der Liste im Haushalt
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.list_entries, public.items;
