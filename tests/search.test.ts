import { describe, expect, it } from 'vitest';
import { parseSearchArgs, toMoment } from '../scripts/search/args.js';
import { formatResult, type Vet } from '../scripts/search/format.js';

const parse = (...args: string[]) => parseSearchArgs(args, new Date('2026-12-19T10:00:00Z'));
const at = ['--lat', '50', '--lng', '20'];

describe('location', () => {
  it('takes coordinates, also negative ones', () => {
    expect(parse('--lat', '51.5', '--lng', '-0.12').location).toEqual({ lat: 51.5, lng: -0.12 });
  });

  it('takes a place', () => {
    expect(parse('--near', 'Kazimierz, Kraków').location).toEqual({ near: 'Kazimierz, Kraków' });
  });

  it.each([[[]], [['--lat', '50']], [['--near', 'x', ...at]], [['--lat', 'a', '--lng', '2']]])('rejects %j', (args) => {
    expect(() => parse(...args)).toThrow();
  });
});

describe('--open-at and --tz', () => {
  it('accepts an offset or Z without --tz', () => {
    expect(toMoment('2026-12-20T18:00+01:00', undefined)).toBe('2026-12-20T17:00:00.000Z');
    expect(toMoment('2026-12-20T18:00:00Z', undefined)).toBe('2026-12-20T18:00:00.000Z');
  });

  it('refuses to guess the time zone', () => {
    expect(() => parse(...at, '--open-at', '2026-12-20T18:00')).toThrow('--tz is required');
  });

  it('reads a time without offset in --tz, winter and summer', () => {
    expect(toMoment('2026-12-20T18:00', 'Europe/Warsaw')).toBe('2026-12-20T17:00:00.000Z');
    expect(toMoment('2026-07-20T18:00', 'Europe/Warsaw')).toBe('2026-07-20T16:00:00.000Z');
    expect(toMoment('2026-07-20T18:00', 'Europe/London')).toBe('2026-07-20T17:00:00.000Z');
    expect(toMoment('2026-12-20T18:00', 'America/New_York')).toBe('2026-12-20T23:00:00.000Z');
  });

  it('rejects local times that are skipped or repeated by daylight saving', () => {
    expect(() => toMoment('2027-03-28T02:30', 'Europe/Warsaw')).toThrow('does not exist');
    expect(() => toMoment('2026-10-25T02:30', 'Europe/Warsaw')).toThrow('happens twice');
  });

  it.each(['tomorrow', '2026-12-20', '2026-02-30T10:00', '2026-12-20T25:00', '2026-12-20T18:00+1'])(
    'rejects "%s"',
    (text) => {
      expect(() => toMoment(text, 'Europe/Warsaw')).toThrow('Invalid');
    },
  );

  it('rejects an unknown time zone', () => {
    expect(() => toMoment('2026-12-20T18:00', 'Europe/Krakow')).toThrow('Unknown time zone');
  });
});

describe('options', () => {
  it('maps filters to function parameters', () => {
    const { params, json } = parse(
      ...at, '--open-now', '--species', 'Cat,rabbit', '--languages', 'en', '--home-visits', 'no',
      '--limit', '5', '--max-radius-km', '100', '--include-test', '--json',
    );
    expect(params).toEqual({
      p_open_at: '2026-12-19T10:00:00.000Z',
      p_species: ['cat', 'rabbit'],
      p_languages: ['en'],
      p_home_visits: false,
      p_limit: 5,
      p_max_radius_km: 100,
      p_include_test: true,
    });
    expect(json).toBe(true);
  });

  it('splits a list that PowerShell passed with spaces', () => {
    expect(parse(...at, '--species', 'cat rabbit').params.p_species).toEqual(['cat', 'rabbit']);
  });

  it('leaves defaults to the database', () => {
    expect(parse(...at).params).toEqual({});
  });

  it.each([
    ['--open-at', '2026-12-20T18:00Z'],
    ['--open-now'],
    ['--specialties', 'surgery'],
  ])('--emergency cannot be combined with %s', (...args) => {
    expect(() => parse(...at, '--emergency', ...args)).toThrow('cannot be combined');
  });

  it('rejects --open-at with --open-now, bad --home-visits and unknown options', () => {
    expect(() => parse(...at, '--open-now', '--open-at', '2026-12-20T18:00Z')).toThrow('either');
    expect(() => parse(...at, '--home-visits', 'maybe')).toThrow('yes or no');
    expect(() => parse(...at, '--emergncy')).toThrow();
  });
});

describe('output', () => {
  const vet: Vet = {
    name: 'Vet A', distance_km: 0.4, city: 'Kraków', timezone: 'Europe/Warsaw', phone: null, is_24h: false,
    accepts_emergencies: true, open_until_local: '2026-12-21T02:00:00', hours_on_requested_day: '20:00-24:00',
  };
  const query = { open_at: '2026-12-20T22:00:00Z', mode: 'standard', max_radius_km: 50 };

  it('shows a table with flags and next-day closing', () => {
    const table = formatResult({ query, results: [vet], nearest_outside_radius: null });
    expect(table).toContain('02:00 next day');
    expect(table).toContain('emergency');
    expect(table).not.toContain('24h');
  });

  it('names the nearest match beyond the radius', () => {
    expect(formatResult({ query, results: [], nearest_outside_radius: { ...vet, distance_km: 612.3 } })).toBe(
      'No match within 50 km. Nearest match: Vet A, 612.3 km.',
    );
  });

  it('says so when nothing matches', () => {
    expect(formatResult({ query, results: [], nearest_outside_radius: null })).toBe('No matching vets found.');
  });
});
