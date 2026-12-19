-- PostGIS for distance search in later iterations
create extension if not exists postgis with schema extensions;

-- One row per import run
create table public.import_runs (
  id                     bigint generated always as identity primary key,
  source_file            text not null,
  started_at             timestamptz not null default now(),
  finished_at            timestamptz,
  status                 text not null default 'running'
                         check (status in ('running', 'succeeded', 'failed')),
  rows_read              integer,
  rows_imported          integer,
  rows_skipped           integer,
  providers_deactivated  integer,
  providers_reactivated  integer,
  report                 jsonb
);

create table public.providers (
  id                   integer primary key,          -- id from the sheet, never reused
  type                 text not null check (type in
                         ('vet','groomer','behaviorist','trainer','pet_sitter','pet_hotel','pet_cemetery')),
  name                 text not null,
  country              char(2) not null check (country ~ '^[A-Z]{2}$'),
  city                 text not null,
  street_address       text,
  postal_code          text,
  region               text,
  latitude             double precision check (latitude between -90 and 90),
  longitude            double precision check (longitude between -180 and 180),
  location             extensions.geography(Point, 4326)
                         generated always as (
                           case when latitude is not null and longitude is not null
                             then extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography
                           end
                         ) stored,
  location_source      text check (location_source in ('sheet', 'nominatim')),
  geocoded_address     text,                          -- address string last sent to Nominatim
  timezone             text not null,
  phone                text,
  email                text,
  website              text,
  profile_url          text,
  booking_url          text,
  species              text[] not null default '{}' check (species <@ array
                         ['dog','cat','rabbit','rodent','ferret','bird','reptile','fish','other_exotic']::text[]),
  specialties          text[] not null default '{}' check (specialties <@ array
                         ['general_practice','surgery','internal_medicine','dermatology','dentistry','cardiology',
                          'orthopedics','ophthalmology','oncology','neurology','diagnostic_imaging','exotic_animals']::text[]),
  services             text[] not null default '{}' check (services <@ array
                         ['grooming','training','behavior_consultation','dog_walking','home_visits',
                          'overnight_care','boarding','burial','cremation']::text[]),
  home_visits          boolean,
  service_area         text,
  languages            text[] not null default '{}',
  is_24h               boolean,
  accepts_emergencies  boolean,
  hours_notes          text,
  last_verified        date,
  is_active            boolean not null default true,
  first_imported_at    timestamptz not null default now(),
  last_seen_at         timestamptz not null default now(),
  deactivated_at       timestamptz,
  last_import_run_id   bigint references public.import_runs(id),
  updated_at           timestamptz not null default now()
);

create index providers_location_idx    on public.providers using gist (location);
create index providers_type_active_idx on public.providers (type, is_active);

-- Opening hours in the provider's local time. weekday: 1 = Monday … 7 = Sunday (ISO)
create table public.provider_opening_hours (
  id           bigint generated always as identity primary key,
  provider_id  integer not null references public.providers(id) on delete cascade,
  weekday      smallint not null check (weekday between 1 and 7),
  opens_at     time not null,
  closes_at    time not null,          -- '24:00' is allowed and means end of day
  check (closes_at > opens_at)
);

create index provider_opening_hours_lookup_idx on public.provider_opening_hours (provider_id, weekday);

-- No public access in this iteration. Only the secret key (service role) can read or write.
alter table public.import_runs            enable row level security;
alter table public.providers              enable row level security;
alter table public.provider_opening_hours enable row level security;

-- New Supabase projects no longer grant table access to API roles by default.
-- Only service_role gets access; anon and authenticated get none.
grant select, insert, update, delete
  on public.import_runs, public.providers, public.provider_opening_hours
  to service_role;

-- Applies a whole import in one transaction.
create function public.apply_provider_import(p_run_id bigint, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_imported        integer;
  v_reactivated     integer;
  v_deactivated     integer;
  v_deactivated_ids jsonb;
begin
  -- Count before the upsert sets everything in p_rows to active.
  select count(*) into v_reactivated
  from providers p
  where not p.is_active
    and p.id in (select r.id from jsonb_to_recordset(p_rows) as r(id integer));

  insert into providers (
    id, type, name, country, city, street_address, postal_code, region,
    latitude, longitude, location_source, geocoded_address, timezone,
    phone, email, website, profile_url, booking_url,
    species, specialties, services, home_visits, service_area, languages,
    is_24h, accepts_emergencies, hours_notes, last_verified,
    is_active, deactivated_at, last_seen_at, last_import_run_id, updated_at
  )
  select
    r.id, r.type, r.name, r.country, r.city, r.street_address, r.postal_code, r.region,
    r.latitude, r.longitude, r.location_source, r.geocoded_address, r.timezone,
    r.phone, r.email, r.website, r.profile_url, r.booking_url,
    coalesce(r.species, '{}'), coalesce(r.specialties, '{}'), coalesce(r.services, '{}'),
    r.home_visits, r.service_area, coalesce(r.languages, '{}'),
    r.is_24h, r.accepts_emergencies, r.hours_notes, r.last_verified,
    true, null, now(), p_run_id, now()
  from jsonb_to_recordset(p_rows) as r(
    id integer, type text, name text, country text, city text,
    street_address text, postal_code text, region text,
    latitude double precision, longitude double precision,
    location_source text, geocoded_address text, timezone text,
    phone text, email text, website text, profile_url text, booking_url text,
    species text[], specialties text[], services text[],
    home_visits boolean, service_area text, languages text[],
    is_24h boolean, accepts_emergencies boolean, hours_notes text, last_verified date
  )
  on conflict (id) do update set
    type                = excluded.type,
    name                = excluded.name,
    country             = excluded.country,
    city                = excluded.city,
    street_address      = excluded.street_address,
    postal_code         = excluded.postal_code,
    region              = excluded.region,
    latitude            = excluded.latitude,
    longitude           = excluded.longitude,
    location_source     = excluded.location_source,
    geocoded_address    = excluded.geocoded_address,
    timezone            = excluded.timezone,
    phone               = excluded.phone,
    email               = excluded.email,
    website             = excluded.website,
    profile_url         = excluded.profile_url,
    booking_url         = excluded.booking_url,
    species             = excluded.species,
    specialties         = excluded.specialties,
    services            = excluded.services,
    home_visits         = excluded.home_visits,
    service_area        = excluded.service_area,
    languages           = excluded.languages,
    is_24h              = excluded.is_24h,
    accepts_emergencies = excluded.accepts_emergencies,
    hours_notes         = excluded.hours_notes,
    last_verified       = excluded.last_verified,
    is_active           = true,
    deactivated_at      = null,
    last_seen_at        = now(),
    last_import_run_id  = p_run_id,
    updated_at          = now();

  get diagnostics v_imported = row_count;

  delete from provider_opening_hours h
  where h.provider_id in (select r.id from jsonb_to_recordset(p_rows) as r(id integer));

  insert into provider_opening_hours (provider_id, weekday, opens_at, closes_at)
  select r.id, h.weekday, h.opens_at, h.closes_at
  from jsonb_to_recordset(p_rows) as r(id integer, hours jsonb)
  cross join lateral jsonb_to_recordset(r.hours)
    as h(weekday smallint, opens_at time, closes_at time);

  with deactivated as (
    update providers p
    set is_active = false, deactivated_at = now()
    where p.is_active
      and p.id not in (select r.id from jsonb_to_recordset(p_rows) as r(id integer))
    returning p.id
  )
  select count(*), coalesce(jsonb_agg(d.id order by d.id), '[]'::jsonb)
  into v_deactivated, v_deactivated_ids
  from deactivated d;

  return jsonb_build_object(
    'imported', v_imported,
    'reactivated', v_reactivated,
    'deactivated', v_deactivated,
    'deactivated_ids', v_deactivated_ids
  );
end;
$$;

revoke execute on function public.apply_provider_import(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.apply_provider_import(bigint, jsonb) to service_role;
