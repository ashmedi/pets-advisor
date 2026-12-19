-- Test providers have ids of 900000 and above.
alter table public.providers
  add column is_test boolean generated always as (id >= 900000) stored;
create index providers_is_test_idx on public.providers (is_test);

alter table public.import_runs
  add column scope text check (scope in ('real', 'test'));

drop function public.apply_provider_import(bigint, jsonb, integer[]);

-- Applies a whole import in one transaction.
-- p_scope: 'real' or 'test'. Only providers in that scope can be deactivated.
-- p_keep_ids: ids of sheet rows skipped because of errors. Those providers are left untouched.
create function public.apply_provider_import(p_run_id bigint, p_rows jsonb, p_scope text, p_keep_ids integer[] default '{}')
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
  if p_scope is null or p_scope not in ('real', 'test') then
    raise exception 'p_scope must be real or test, got %', coalesce(p_scope, 'null');
  end if;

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
      and p.is_test = (p_scope = 'test')
      and p.id not in (select r.id from jsonb_to_recordset(p_rows) as r(id integer))
      and p.id <> all (p_keep_ids)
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

revoke execute on function public.apply_provider_import(bigint, jsonb, text, integer[]) from public, anon, authenticated;
grant execute on function public.apply_provider_import(bigint, jsonb, text, integer[]) to service_role;
