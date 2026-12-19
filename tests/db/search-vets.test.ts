/**
 * Runs against the Supabase project in .env.local. It only touches the fixture ids 999001–999099.
 * Each group of fixture vets sits in its own spot in the South Pacific, far from real and
 * generated providers and from the other groups.
 */
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../../scripts/import/env.js';

const env = loadEnv();
const db = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const LAT = -40;
const spot = {
  order: -150, radius: -140, outside: -130, open: -120, zones: -110,
  overnight: -100, midnight: -90, emergency: -80, filters: -70, excluded: -60,
};
/** Degrees of latitude for a distance in km. */
const km = (distance: number) => distance / 111;

type Hours = [weekday: number, opens: string, closes: string];
interface Fixture {
  id: number;
  lng: number;
  north?: number;
  hours?: Hours[];
  extra?: Record<string, unknown>;
}

const everyDay: Hours[] = [1, 2, 3, 4, 5, 6, 7].map((d) => [d, '00:00', '24:00']);
/** A weekday that is neither today nor a neighbouring day in any time zone. */
const notToday = ((new Date().getUTCDay() + 3) % 7) + 1;

const fixtures: Fixture[] = [
  { id: 999001, lng: spot.order, north: 3 },
  { id: 999002, lng: spot.order, north: 1 },
  { id: 999004, lng: spot.order, north: 2 },
  { id: 999003, lng: spot.order, north: 2 },
  { id: 999010, lng: spot.radius, north: 10 },
  { id: 999011, lng: spot.radius, north: 40 },
  { id: 999012, lng: spot.radius, north: 60 },
  { id: 999020, lng: spot.outside, north: 80 },
  { id: 999030, lng: spot.open, hours: [[1, '08:00', '12:00'], [1, '14:00', '19:00']] },
  { id: 999040, lng: spot.zones, north: 1, hours: [[1, '09:00', '17:00']] },
  { id: 999041, lng: spot.zones, north: 2, hours: [[1, '09:00', '17:00']], extra: { timezone: 'Europe/London' } },
  { id: 999050, lng: spot.overnight, hours: [[1, '20:00', '24:00'], [2, '00:00', '02:00']] },
  { id: 999060, lng: spot.midnight, hours: [[1, '08:00', '24:00']] },
  { id: 999070, lng: spot.emergency, north: 1, extra: { is_24h: true } },
  {
    id: 999071, lng: spot.emergency, north: 2, hours: everyDay,
    extra: { accepts_emergencies: true, species: ['rabbit'] },
  },
  {
    id: 999072, lng: spot.emergency, north: 3, hours: [[notToday, '09:00', '10:00']],
    extra: { accepts_emergencies: true },
  },
  {
    id: 999073, lng: spot.emergency, north: 4, hours: everyDay,
    extra: { is_24h: false, accepts_emergencies: false },
  },
  {
    id: 999080, lng: spot.filters, north: 1,
    extra: {
      species: ['dog', 'cat'], specialties: ['general_practice', 'dermatology'],
      languages: ['pl', 'en'], home_visits: true,
    },
  },
  {
    id: 999081, lng: spot.filters, north: 2,
    extra: { specialties: ['general_practice'], languages: ['pl'], home_visits: false },
  },
  { id: 999082, lng: spot.filters, north: 3, extra: { species: [] } },
  { id: 999090, lng: spot.excluded, north: 1, extra: { is_active: false } },
  { id: 999091, lng: spot.excluded, extra: { latitude: null, longitude: null } },
  { id: 999092, lng: spot.excluded, north: 2, extra: { type: 'groomer' } },
  { id: 999093, lng: spot.excluded, north: 3 },
];

async function removeFixtures() {
  const { error } = await db.from('providers').delete().gte('id', 999001).lte('id', 999099);
  if (error) throw new Error(`Could not delete the fixture: ${error.message}`);
}

beforeAll(async () => {
  await removeFixtures();
  const providers = fixtures.map((f) => ({
    id: f.id,
    type: 'vet',
    name: `[TEST] Search fixture ${f.id}`,
    country: 'PL',
    city: 'Fixture',
    timezone: 'Europe/Warsaw',
    latitude: LAT + km(f.north ?? 0),
    longitude: f.lng,
    species: ['cat'],
    specialties: [],
    languages: [],
    is_active: true,
    home_visits: null,
    is_24h: null,
    accepts_emergencies: null,
    ...f.extra,
  }));
  const inserted = await db.from('providers').insert(providers);
  if (inserted.error) throw new Error(`Could not insert the fixture: ${inserted.error.message}`);

  const hours = fixtures.flatMap((f) =>
    (f.hours ?? []).map(([weekday, opens_at, closes_at]) => ({ provider_id: f.id, weekday, opens_at, closes_at })),
  );
  const rows = await db.from('provider_opening_hours').insert(hours);
  if (rows.error) throw new Error(`Could not insert opening hours: ${rows.error.message}`);
});

afterAll(removeFixtures);

interface Vet {
  id: number;
  distance_km: number;
  is_open_at_requested_time: boolean | null;
  open_until_local: string | null;
  hours_on_requested_day: string | null;
}
interface Result {
  query: Record<string, unknown>;
  results: Vet[];
  nearest_outside_radius: Vet | null;
}

async function search(lng: number, params: Record<string, unknown> = {}): Promise<Result> {
  const { data, error } = await db.rpc('search_vets', { p_lat: LAT, p_lng: lng, p_include_test: true, ...params });
  if (error) throw new Error(error.message);
  return data as Result;
}
const ids = (result: Result) => result.results.map((v) => v.id);

// 11 January 2027 and 12 July 2027 are Mondays. Warsaw is UTC+1 in January and UTC+2 in July.
const monday = (time: string) => `2027-01-11T${time}:00+01:00`;
const tuesday = (time: string) => `2027-01-12T${time}:00+01:00`;

describe('distance and selection', () => {
  it('returns the 3 closest, breaking ties by id', async () => {
    const result = await search(spot.order);
    expect(ids(result)).toEqual([999002, 999003, 999004]);
    expect(result.results[0]!.distance_km).toBe(1);
    expect(result.nearest_outside_radius).toBeNull();
    expect(ids(await search(spot.order, { p_limit: 2 }))).toEqual([999002, 999003]);
  });

  it('reaches up to 50 km when nothing is nearer', async () => {
    expect(ids(await search(spot.radius))).toEqual([999010, 999011]);
  });

  it('returns the nearest match beyond the radius when there is none inside', async () => {
    const result = await search(spot.outside);
    expect(result.results).toEqual([]);
    expect(result.nearest_outside_radius?.id).toBe(999020);
    expect(result.nearest_outside_radius?.distance_km).toBeGreaterThan(50);
  });

  it('returns nothing when nothing matches anywhere', async () => {
    const result = await search(spot.order, { p_languages: ['zz'] });
    expect(result.results).toEqual([]);
    expect(result.nearest_outside_radius).toBeNull();
  });
});

describe('open at a moment', () => {
  it.each([
    ['inside a range', '09:00', true],
    ['exactly at opening', '08:00', true],
    ['exactly at closing', '12:00', false],
    ['between two ranges', '13:00', false],
  ])('%s', async (_label, time, open) => {
    const result = await search(spot.open, { p_open_at: monday(time) });
    expect(ids(result).includes(999030)).toBe(open);
  });

  it('describes the matching range and the day', async () => {
    const [vet] = (await search(spot.open, { p_open_at: monday('15:00') })).results;
    expect(vet).toMatchObject({
      is_open_at_requested_time: true,
      open_until_local: '2027-01-11T19:00:00',
      hours_on_requested_day: '08:00-12:00, 14:00-19:00',
    });
  });

  it('leaves the time fields empty without a time filter', async () => {
    const [vet] = (await search(spot.open)).results;
    expect(vet).toMatchObject({ is_open_at_requested_time: null, open_until_local: null });
  });

  it('uses the time zone of each vet', async () => {
    // 09:30 in Warsaw is 08:30 in London.
    expect(ids(await search(spot.zones, { p_open_at: monday('09:30') }))).toEqual([999040]);
  });

  it.each(['2027-01-11T08:30:00+01:00', '2027-07-12T08:30:00+02:00'])(
    'keeps local hours across daylight saving time (%s)',
    async (moment) => {
      expect(ids(await search(spot.open, { p_open_at: moment }))).toEqual([999030]);
    },
  );

  it('is closed an hour earlier in summer too', async () => {
    expect(ids(await search(spot.open, { p_open_at: '2027-07-12T07:30:00+02:00' }))).not.toContain(999030);
  });

  it('follows an overnight range into the next day', async () => {
    const [after] = (await search(spot.overnight, { p_open_at: tuesday('01:00') })).results;
    expect(after).toMatchObject({ id: 999050, open_until_local: '2027-01-12T02:00:00' });
    const [before] = (await search(spot.overnight, { p_open_at: monday('23:00') })).results;
    expect(before).toMatchObject({ id: 999050, open_until_local: '2027-01-12T02:00:00' });
  });

  it('is open at 23:59 when closing at 24:00', async () => {
    const [vet] = (await search(spot.midnight, { p_open_at: monday('23:59') })).results;
    expect(vet).toMatchObject({ id: 999060, open_until_local: '2027-01-12T00:00:00' });
  });
});

describe('emergency mode', () => {
  const emergency = (params: Record<string, unknown> = {}) =>
    search(spot.emergency, { p_mode: 'emergency', p_limit: 10, ...params });

  it('returns open vets that are 24h or accept emergencies', async () => {
    const result = await emergency();
    expect(ids(result)).toEqual([999070, 999071]);
    expect(result.results.map((v) => v.is_open_at_requested_time)).toEqual([true, true]);
    expect(result.results[0]).toMatchObject({ open_until_local: null, hours_on_requested_day: null });
  });

  it('ignores the requested time and specialties', async () => {
    const result = await emergency({ p_open_at: monday('03:00'), p_specialties: ['oncology'] });
    expect(ids(result)).toEqual([999070, 999071]);
    expect(result.query).toMatchObject({ open_at: null, specialties: [] });
  });

  it('still filters by species', async () => {
    expect(ids(await emergency({ p_species: ['rabbit'] }))).toEqual([999071]);
  });
});

describe('filters', () => {
  it.each([
    ['all species must match', { p_species: ['cat', 'dog'] }, [999080]],
    ['a vet without species never matches', { p_species: ['cat'] }, [999080, 999081]],
    ['all specialties must match', { p_specialties: ['general_practice', 'dermatology'] }, [999080]],
    ['any language may match', { p_languages: ['en', 'fi'] }, [999080]],
    ['home visits yes', { p_home_visits: true }, [999080]],
    ['home visits no', { p_home_visits: false }, [999081]],
  ])('%s', async (_label, params, expected) => {
    expect(ids(await search(spot.filters, params))).toEqual(expected);
  });
});

describe('never returned', () => {
  it('skips inactive vets, vets without coordinates and other types', async () => {
    expect(ids(await search(spot.excluded, { p_limit: 10 }))).toEqual([999093]);
  });

  it('skips test vets unless asked for', async () => {
    const result = await search(spot.excluded, { p_include_test: false });
    const returned = [...result.results, result.nearest_outside_radius].filter((v) => v !== null);
    expect(returned.filter((v) => v.id >= 900000)).toEqual([]);
  });
});

describe('invalid input', () => {
  it.each([
    [{ p_lat: 91 }, 'p_lat'],
    [{ p_lng: 181 }, 'p_lng'],
    [{ p_mode: 'urgent' }, 'p_mode'],
    [{ p_limit: 0 }, 'p_limit'],
    [{ p_limit: 11 }, 'p_limit'],
    [{ p_max_radius_km: 0 }, 'p_max_radius_km'],
    [{ p_max_radius_km: 201 }, 'p_max_radius_km'],
    [{ p_species: ['dragon'] }, 'p_species'],
    [{ p_specialties: ['magic'] }, 'p_specialties'],
    [{ p_languages: ['EN'] }, 'p_languages'],
  ])('rejects %o', async (params, message) => {
    await expect(search(spot.order, params)).rejects.toThrow(new RegExp(`^${message} (must|contains)`));
  });
});
