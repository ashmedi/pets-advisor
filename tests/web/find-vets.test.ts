import { describe, expect, it, vi } from 'vitest';
import { findVets, findVetsInput, forModel, forStorage, type FindVetsContext } from '../../lib/chat/find-vets';
import { createGeocoder, type GeocodeCache, type Place } from '../../lib/chat/geocode';
import { toMoment } from '../../lib/chat/time';
import type { Vet } from '../../lib/chat/vets';

const vet: Vet = {
  id: 1, name: 'Vet', distance_km: 0.4, street_address: 'Street 1', postal_code: '30-001', city: 'Kraków',
  latitude: 50.05, longitude: 19.94, phone: '+48 123', website: 'https://vet.example', booking_url: null,
  species: ['cat'], specialties: [], is_24h: false, accepts_emergencies: true, is_open_at_requested_time: true,
  open_until_local: '2026-12-20T19:00:00', hours_on_requested_day: '09:00-19:00',
};

function context(overrides: Partial<FindVetsContext> = {}) {
  const search = vi.fn(async (_params: Record<string, unknown>) => ({ results: [vet], nearest_outside_radius: null }));
  return {
    lang: 'en' as const,
    timezone: 'Europe/Warsaw',
    testMode: true,
    geocode: async () => ({ name: 'Kazimierz, Kraków', lat: 50.05, lng: 19.95 }),
    now: () => new Date('2026-12-20T10:00:00Z'),
    ...overrides,
    search,
  };
}

const place = { source: 'place' as const, query: 'Kazimierz' };

describe('local time', () => {
  it.each([
    ['2026-12-20T18:00', 'Europe/Warsaw', '2026-12-20T17:00:00.000Z'],
    ['2026-07-01T18:00', 'Europe/London', '2026-07-01T17:00:00.000Z'],
    ['2026-03-28T18:00', 'Europe/Warsaw', '2026-03-28T17:00:00.000Z'],
    ['2026-03-29T18:00', 'Europe/Warsaw', '2026-03-29T16:00:00.000Z'],
    ['2026-03-28T18:00', 'Europe/London', '2026-03-28T18:00:00.000Z'],
    ['2026-03-29T18:00', 'Europe/London', '2026-03-29T17:00:00.000Z'],
    ['2026-10-24T18:00', 'Europe/Warsaw', '2026-10-24T16:00:00.000Z'],
    ['2026-10-25T18:00', 'Europe/Warsaw', '2026-10-25T17:00:00.000Z'],
    ['2026-10-25T18:00', 'Europe/London', '2026-10-25T18:00:00.000Z'],
  ])('%s in %s', (local, zone, expected) => {
    expect(toMoment(local, zone)?.toISOString()).toBe(expected);
  });

  it('rejects a date that does not exist', () => {
    expect(toMoment('2026-02-30T10:00', 'Europe/Warsaw')).toBeNull();
  });
});

describe('find_vets', () => {
  it('searches three vets within 50 km at the local time', async () => {
    const c = context();
    await findVets({ location: place, species: ['cat'], time: { kind: 'at', local: '2026-12-21T18:00' } }, c);
    expect(c.search.mock.calls[0]![0]).toMatchObject({
      p_open_at: '2026-12-21T17:00:00.000Z', p_species: ['cat'], p_limit: 3, p_max_radius_km: 50,
      p_include_test: true, p_mode: 'standard',
    });
  });

  it('uses no time filter for "any"', async () => {
    const c = context();
    await findVets({ location: place, time: { kind: 'any' } }, c);
    expect(c.search.mock.calls[0]![0].p_open_at).toBeNull();
  });

  it('allows 15 minutes in the past, not more', async () => {
    const at = (local: string) => findVets({ location: place, time: { kind: 'at', local } }, context());
    expect(await at('2026-12-20T10:50')).toHaveProperty('results');
    expect(await at('2026-12-20T10:30')).toEqual({ error: 'time_in_past' });
  });

  it('reports the errors', async () => {
    const time = { kind: 'now' as const };
    expect(await findVets({ location: { source: 'shared' }, time }, context())).toEqual({ error: 'no_shared_location' });
    expect(await findVets({ location: place, time }, context({ geocode: async () => null }))).toEqual({
      error: 'place_not_found',
    });
  });

  it('keeps contact details away from the model and the database', async () => {
    const output = await findVets({ location: place, time: { kind: 'now' } }, context());
    for (const text of [JSON.stringify(forModel(output)), JSON.stringify(forStorage(output))]) {
      expect(text).not.toMatch(/\+48|https|Street|50\.05/);
    }
    expect(forStorage(output)).toEqual({ results: [{ id: 1, distance_km: 0.4 }], nearest_outside_radius: null });
  });

  it('validates the parameters', () => {
    const valid = { location: place, time: { kind: 'now' } };
    expect(findVetsInput.safeParse(valid).success).toBe(true);
    for (const bad of [
      { species: ['dragon'] }, { languages: ['polish'] }, { time: { kind: 'at', local: 'tomorrow' } },
      { location: { source: 'place', query: '' } },
    ]) {
      expect(findVetsInput.safeParse({ ...valid, ...bad }).success).toBe(false);
    }
  });
});

describe('geocoding', () => {
  it('rounds to 2 decimals and asks Nominatim once per place', async () => {
    const saved = new Map<string, Place | null>();
    const cache: GeocodeCache = {
      getPlace: async (key) => saved.get(key),
      savePlace: async (key, value) => void saved.set(key, value),
    };
    const request = vi.fn(async () => [{ lat: '50.051234', lon: '19.944567', display_name: 'Kazimierz' }]);
    const geocode = createGeocoder(cache, request);
    const first = await geocode(' Kazimierz ', 'pl');
    expect(first).toEqual({ name: 'Kazimierz', lat: 50.05, lng: 19.94 });
    expect(await geocode('kazimierz', 'pl')).toEqual(first);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
