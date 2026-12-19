-- Finds vets for a request. The contract is in docs/specs/iteration-2-vet-search.md.
create function public.search_vets(
  p_lat            double precision,
  p_lng            double precision,
  p_mode           text default 'standard',
  p_open_at        timestamptz default null,
  p_species        text[] default '{}',
  p_specialties    text[] default '{}',
  p_home_visits    boolean default null,
  p_languages      text[] default '{}',
  p_limit          integer default 3,
  p_max_radius_km  double precision default 50,
  p_include_test   boolean default false
) returns jsonb
language plpgsql
stable
set search_path = public, extensions
as $$
declare
  v_species      text[] := coalesce(p_species, '{}');
  v_specialties  text[] := coalesce(p_specialties, '{}');
  v_languages    text[] := coalesce(p_languages, '{}');
  v_include_test boolean := coalesce(p_include_test, false);
  v_emergency    boolean;
  v_moment       timestamptz;  -- the moment a vet must be open at; null = no time filter
  v_point        geography;
  v_results      jsonb;
  v_outside      jsonb;
begin
  if p_lat is null or p_lat not between -90 and 90 then
    raise exception 'p_lat must be between -90 and 90';
  end if;
  if p_lng is null or p_lng not between -180 and 180 then
    raise exception 'p_lng must be between -180 and 180';
  end if;
  if p_mode is null or p_mode not in ('standard', 'emergency') then
    raise exception 'p_mode must be standard or emergency';
  end if;
  if p_limit is null or p_limit not between 1 and 10 then
    raise exception 'p_limit must be between 1 and 10';
  end if;
  if p_max_radius_km is null or p_max_radius_km not between 1 and 200 then
    raise exception 'p_max_radius_km must be between 1 and 200';
  end if;
  if not v_species <@ array
      ['dog','cat','rabbit','rodent','ferret','bird','reptile','fish','other_exotic']::text[] then
    raise exception 'p_species contains an unknown value: %', v_species;
  end if;
  if not v_specialties <@ array
      ['general_practice','surgery','internal_medicine','dermatology','dentistry','cardiology',
       'orthopedics','ophthalmology','oncology','neurology','diagnostic_imaging','exotic_animals']::text[] then
    raise exception 'p_specialties contains an unknown value: %', v_specialties;
  end if;
  if exists (select 1 from unnest(v_languages) as l(code) where l.code is null or l.code !~ '^[a-z]{2}$') then
    raise exception 'p_languages must contain 2-letter lowercase codes: %', v_languages;
  end if;

  v_emergency := p_mode = 'emergency';
  if v_emergency then
    v_moment := now();
    v_specialties := '{}';  -- ignored in emergency mode, as is p_open_at
  else
    v_moment := p_open_at;
  end if;
  v_point := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;

  with matches as not materialized (
    select p.id, p.location, st_distance(p.location, v_point) as distance_m
    from providers p
    where p.type = 'vet'
      and p.is_active
      and p.location is not null
      and (v_include_test or not p.is_test)
      and p.species @> v_species
      and p.specialties @> v_specialties
      and (p_home_visits is null or p.home_visits = p_home_visits)
      and (cardinality(v_languages) = 0 or p.languages && v_languages)
      and (not v_emergency or p.is_24h is true or p.accepts_emergencies is true)
      and (
        v_moment is null
        or exists (
          select 1 from provider_opening_hours h
          where h.provider_id = p.id
            and h.weekday = extract(isodow from v_moment at time zone p.timezone)
            and h.opens_at <= (v_moment at time zone p.timezone)::time
            and (v_moment at time zone p.timezone)::time < h.closes_at
        )
        -- A 24h vet without any opening-hours rows counts as always open.
        or (p.is_24h is true
            and not exists (select 1 from provider_opening_hours h where h.provider_id = p.id))
      )
  ),
  nearby as (
    select m.id, m.distance_m, false as outside
    from matches m
    where st_dwithin(m.location, v_point, p_max_radius_km * 1000)
    order by m.distance_m, m.id
    limit p_limit
  ),
  farther as (
    select m.id, m.distance_m, true as outside
    from matches m
    where not exists (select 1 from nearby)
    order by m.distance_m, m.id
    limit 1
  ),
  picked as (
    select * from nearby
    union all
    select * from farther
  ),
  described as (
    select
      k.outside,
      k.distance_m,
      p.id,
      jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'distance_km', round((k.distance_m / 1000)::numeric, 1),
        'street_address', p.street_address,
        'postal_code', p.postal_code,
        'city', p.city,
        'country', p.country,
        'latitude', p.latitude,
        'longitude', p.longitude,
        'timezone', p.timezone,
        'phone', p.phone,
        'website', p.website,
        'booking_url', p.booking_url,
        'species', p.species,
        'specialties', p.specialties,
        'languages', p.languages,
        'home_visits', p.home_visits,
        'is_24h', p.is_24h,
        'accepts_emergencies', p.accepts_emergencies,
        'is_open_at_requested_time', case when v_moment is not null then true end,
        'open_until_local',
          case when v_moment is not null and p.is_24h is not true then
            (
              select to_char(
                -- Open past midnight: continue with the next day's range starting at 00:00.
                case when h.closes_at = time '24:00' then coalesce(
                       (select (t.local_at::date + 1) + n.closes_at
                        from provider_opening_hours n
                        where n.provider_id = p.id
                          and n.weekday = h.weekday % 7 + 1
                          and n.opens_at = time '00:00'),
                       t.local_at::date + h.closes_at)
                     else t.local_at::date + h.closes_at
                end,
                'YYYY-MM-DD"T"HH24:MI:SS')
              from provider_opening_hours h
              where h.provider_id = p.id
                and h.weekday = extract(isodow from t.local_at)
                and h.opens_at <= t.local_at::time
                and t.local_at::time < h.closes_at
              order by h.closes_at desc
              limit 1
            )
          end,
        'hours_on_requested_day',
          case when exists (select 1 from provider_opening_hours h where h.provider_id = p.id) then
            coalesce(
              (select string_agg(left(h.opens_at::text, 5) || '-' || left(h.closes_at::text, 5), ', '
                                 order by h.opens_at)
               from provider_opening_hours h
               where h.provider_id = p.id and h.weekday = extract(isodow from t.local_at)),
              'closed')
          end,
        'hours_notes', p.hours_notes
      ) as vet
    from picked k
    join providers p on p.id = k.id
    cross join lateral (select coalesce(v_moment, now()) at time zone p.timezone as local_at) t
  )
  select
    coalesce(jsonb_agg(d.vet order by d.distance_m, d.id) filter (where not d.outside), '[]'::jsonb),
    jsonb_agg(d.vet) filter (where d.outside) -> 0
  into v_results, v_outside
  from described d;

  return jsonb_build_object(
    'query', jsonb_build_object(
      'mode', p_mode,
      'lat', p_lat,
      'lng', p_lng,
      'open_at', case when not v_emergency
                      then to_char(p_open_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') end,
      'species', v_species,
      'specialties', v_specialties,
      'home_visits', p_home_visits,
      'languages', v_languages,
      'limit', p_limit,
      'max_radius_km', p_max_radius_km,
      'include_test', v_include_test
    ),
    'results', v_results,
    'nearest_outside_radius', v_outside
  );
end;
$$;

revoke execute on function public.search_vets(
  double precision, double precision, text, timestamptz, text[], text[], boolean, text[], integer,
  double precision, boolean) from public, anon, authenticated;
grant execute on function public.search_vets(
  double precision, double precision, text, timestamptz, text[], text[], boolean, text[], integer,
  double precision, boolean) to service_role;
