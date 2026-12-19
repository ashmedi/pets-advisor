import { describe, expect, it, vi } from 'vitest';
import { createHandler, type Dependencies } from '../supabase/functions/search-vets/handler.ts';

const KEY = 'test-key';

async function call(query: string, options: Partial<Dependencies> & { key?: string; method?: string } = {}) {
  const search = vi.fn().mockResolvedValue({ data: { results: [] }, error: null });
  const handler = createHandler({
    apiKey: KEY,
    search,
    now: () => new Date('2026-12-19T10:00:00Z'),
    ...options,
  });
  const response = await handler(
    new Request(`https://example.com/search-vets?${query}`, {
      method: options.method ?? 'GET',
      headers: { 'x-api-key': options.key ?? KEY },
    }),
  );
  return { status: response.status, body: (await response.json()) as { error?: string }, search };
}

describe('access', () => {
  it.each(['', 'wrong', 'test-key2'])('refuses the key "%s" without searching', async (key) => {
    const { status, search } = await call('lat=50&lng=20', { key });
    expect(status).toBe(401);
    expect(search).not.toHaveBeenCalled();
  });

  it('refuses everything while no key is configured', async () => {
    const { status } = await call('lat=50&lng=20', { apiKey: undefined, key: '' });
    expect(status).toBe(500);
  });

  it('allows only GET', async () => {
    expect((await call('lat=50&lng=20', { method: 'POST' })).status).toBe(405);
  });
});

describe('parameters', () => {
  it('passes coordinates and leaves defaults to the database', async () => {
    const { status, body, search } = await call('lat=51.5&lng=-0.12');
    expect(status).toBe(200);
    expect(body).toEqual({ results: [] });
    expect(search).toHaveBeenCalledWith({ p_lat: 51.5, p_lng: -0.12 });
  });

  it('maps every filter', async () => {
    const { search } = await call(
      'lat=50&lng=20&species=Cat,rabbit&specialties=surgery&languages=en&home_visits=no' +
        '&limit=5&max_radius_km=100&include_test=true&open_at=2026-12-20T18:00%2B01:00',
    );
    expect(search).toHaveBeenCalledWith({
      p_lat: 50, p_lng: 20, p_species: ['cat', 'rabbit'], p_specialties: ['surgery'], p_languages: ['en'],
      p_home_visits: false, p_limit: 5, p_max_radius_km: 100, p_include_test: true,
      p_open_at: '2026-12-20T18:00+01:00',
    });
  });

  it('turns open_now into the current moment', async () => {
    const { search } = await call('lat=50&lng=20&open_now=true');
    expect(search).toHaveBeenCalledWith({ p_lat: 50, p_lng: 20, p_open_at: '2026-12-19T10:00:00.000Z' });
  });

  it.each([
    '',
    'lat=50',
    'lat=abc&lng=20',
    'lat=50&lng=20&speceis=cat',
    'lat=50&lng=20&lat=51',
    'lat=50&lng=20&open_at=2026-12-20T18:00',
    'lat=50&lng=20&open_at=2026-02-30T18:00Z',
    'lat=50&lng=20&open_at=2026-12-20T18:00Z&open_now=true',
    'lat=50&lng=20&mode=emergency&open_now=true',
    'lat=50&lng=20&mode=emergency&specialties=surgery',
    'lat=50&lng=20&home_visits=maybe',
    'lat=50&lng=20&limit=2.5',
  ])('answers 400 for "%s"', async (query) => {
    const { status, body, search } = await call(query);
    expect(status).toBe(400);
    expect(body.error).toBeTruthy();
    expect(search).not.toHaveBeenCalled();
  });
});

describe('database errors', () => {
  const failing = (code: string, message: string) => ({
    search: vi.fn().mockResolvedValue({ data: null, error: { code, message } }),
  });

  it('passes on the input errors of search_vets', async () => {
    const { status, body } = await call('lat=91&lng=20', failing('P0001', 'p_lat must be between -90 and 90'));
    expect(status).toBe(400);
    expect(body.error).toContain('p_lat');
  });

  it('hides other errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { status, body } = await call('lat=50&lng=20', failing('42501', 'permission denied for table x'));
    expect(status).toBe(500);
    expect(body).toEqual({ error: 'search failed' });
    vi.restoreAllMocks();
  });
});
