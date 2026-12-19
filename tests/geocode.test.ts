import { describe, expect, it, vi } from 'vitest';
import { addressKey, geocodeProviders, streetForSearch, type ExistingProvider } from '../scripts/import/geocode.js';
import type { Provider } from '../scripts/import/parse-provider.js';

const provider = () =>
  ({
    id: 1,
    street_address: 'Testowa 1',
    postal_code: null,
    city: 'Testowo',
    region: null,
    country: 'PL',
    latitude: null,
    longitude: null,
    location_source: null,
    geocoded_address: null,
  }) as Provider;

const KEY = 'Testowa 1 |  | Testowo |  | PL';

describe('addressKey', () => {
  it('joins the trimmed parts, keeping empty ones', () => {
    expect(addressKey({ ...provider(), street_address: ' Testowa 1 ' })).toBe(KEY);
  });
});

describe('streetForSearch', () => {
  it.each([
    ['ul. Św. Wawrzyńca 27', 'Św. Wawrzyńca 27'],
    ['UL.Okuniewska 41', 'Okuniewska 41'],
    ['8400 NW 36th Street, Suite 450', '8400 NW 36th Street'],
    ['1 Main St Ste. 2B', '1 Main St'],
    ['1 Main St, Unit C', '1 Main St'],
    ['1 Main St #12', '1 Main St'],
  ])('cleans "%s"', (input, expected) => {
    expect(streetForSearch(input)).toBe(expected);
  });

  it.each(['Ulica 5', 'Aleja Pokoju 1', '12 Rue Ste Anne', '3 Unit Road'])('leaves "%s" alone', (street) => {
    expect(streetForSearch(street)).toBe(street);
  });
});

describe('geocodeProviders', () => {
  const stored: ExistingProvider = {
    id: 1,
    is_active: true,
    latitude: 50,
    longitude: 20,
    location_source: 'nominatim',
    geocoded_address: KEY,
  };
  const run = async (existing: ExistingProvider[], search = vi.fn().mockResolvedValue(null)) => {
    const p = provider();
    const stats = await geocodeProviders([p], new Map(existing.map((e) => [e.id, e])), {
      mode: 'geocode',
      search,
      warn: () => {},
    });
    return { p, stats, search };
  };

  it('reuses stored coordinates for an unchanged address, without a call', async () => {
    const { p, search } = await run([stored]);
    expect(search).not.toHaveBeenCalled();
    expect(p).toMatchObject({ latitude: 50, longitude: 20, geocoded_address: KEY });
  });

  it('remembers an address that was not found', async () => {
    const { p, stats } = await run([]);
    expect(stats.notFound).toBe(1);
    expect(p).toMatchObject({ latitude: null, geocoded_address: KEY });
  });

  it('keeps stored values after a network error, so it is retried', async () => {
    const old = { ...stored, geocoded_address: 'old' };
    const { p, stats } = await run([old], vi.fn().mockRejectedValue(new Error('offline')));
    expect(stats.failed).toBe(1);
    expect(p).toMatchObject({ latitude: 50, longitude: 20, geocoded_address: 'old' });
  });
});
