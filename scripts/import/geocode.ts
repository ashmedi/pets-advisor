import type { Provider } from './parse-provider.js';
import type { FileScope } from './scope.js';

export interface ExistingProvider {
  id: number;
  is_active: boolean;
  latitude: number | null;
  longitude: number | null;
  location_source: 'sheet' | 'nominatim' | null;
  geocoded_address: string | null;
}

export interface GeocodeStats {
  calls: number;
  found: number;
  reused: number;
  notFound: number;
  failed: number;
  withoutStreet: number;
  /** Dry run only: addresses a real run would send to Nominatim. */
  wouldGeocode: number;
  /** --no-geocode only: addresses left as they were. */
  notAttempted: number;
}

export type Coordinates = { latitude: number; longitude: number } | null;
export type Search = (provider: Provider) => Promise<Coordinates>;

export function addressKey(
  p: Pick<Provider, 'street_address' | 'postal_code' | 'city' | 'region' | 'country'>,
): string {
  return [p.street_address, p.postal_code, p.city, p.region, p.country].map((v) => (v ?? '').trim()).join(' | ');
}

/**
 * The street as sent to Nominatim, which does not recognise a leading "ul." or a trailing
 * suite or unit number. The database keeps the address as typed.
 */
export function streetForSearch(street: string): string {
  return street
    .replace(/^\s*ul\.\s*/i, '')
    .replace(/[\s,]+(?:(?:suite|ste\.?|unit)\s+|#\s*)(?:[a-z]?\d[\w-]*|[a-z])\s*$/i, '')
    .trim();
}

const NOT_FOUND = 'address not found by Nominatim; check the address or add latitude and longitude';

export interface Place {
  lat: string;
  lon: string;
  display_name: string;
}

/** Nominatim search, at most one request per 1.1 seconds. Call sequentially only. */
export function nominatimClient(email: string) {
  let lastCallEnded = 0;
  return async (query: Record<string, string | null>): Promise<Place[]> => {
    const wait = lastCallEnded + 1100 - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...query, format: 'jsonv2', limit: '1', email })) {
      if (value) params.set(key, value);
    }

    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
        headers: { 'User-Agent': `pets-advisor-import/0.1 (${email})` },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as Place[];
    } finally {
      lastCallEnded = Date.now();
    }
  };
}

/** Structured search for a provider's address. */
export function nominatimSearch(email: string): Search {
  const request = nominatimClient(email);
  return async (p) => {
    const [first] = await request({
      street: p.street_address && streetForSearch(p.street_address),
      city: p.city,
      postalcode: p.postal_code,
      state: p.region,
      countrycodes: p.country.toLowerCase(),
    });
    return first ? { latitude: Number(first.lat), longitude: Number(first.lon) } : null;
  };
}

export type GeocodeMode = 'geocode' | 'dry-run' | 'no-geocode';

/** Test files never go to Nominatim: their addresses are made up. */
export function geocodeMode(scope: FileScope, dryRun: boolean, noGeocode: boolean): GeocodeMode {
  if (noGeocode || scope === 'test') return 'no-geocode';
  return dryRun ? 'dry-run' : 'geocode';
}

export interface GeocodeOptions {
  mode: GeocodeMode;
  search: Search;
  warn: (provider: Provider, message: string) => void;
}

/** Sets latitude, longitude, location_source and geocoded_address on each provider. */
export async function geocodeProviders(
  providers: Provider[],
  existing: Map<number, ExistingProvider>,
  { mode, search, warn }: GeocodeOptions,
): Promise<GeocodeStats> {
  const stats: GeocodeStats = {
    calls: 0, found: 0, reused: 0, notFound: 0, failed: 0, withoutStreet: 0, wouldGeocode: 0, notAttempted: 0,
  };

  for (const p of providers) {
    if (p.location_source === 'sheet') continue;
    if (p.street_address === null) {
      stats.withoutStreet++;
      warn(p, 'no street_address, so no coordinates');
      continue;
    }

    const stored = existing.get(p.id);
    const keepStored = () => {
      if (!stored) return;
      p.latitude = stored.latitude;
      p.longitude = stored.longitude;
      p.location_source = stored.location_source;
      p.geocoded_address = stored.geocoded_address;
    };
    const key = addressKey(p);

    if (stored?.geocoded_address === key) {
      keepStored();
      if (stored.latitude === null) {
        stats.notFound++;
        warn(p, NOT_FOUND);
      } else stats.reused++;
    } else if (mode === 'no-geocode') {
      keepStored();
      stats.notAttempted++;
    } else if (mode === 'dry-run') {
      stats.wouldGeocode++;
    } else {
      stats.calls++;
      try {
        const found = await search(p);
        p.geocoded_address = key;
        if (found) {
          p.latitude = found.latitude;
          p.longitude = found.longitude;
          p.location_source = 'nominatim';
          stats.found++;
        } else {
          stats.notFound++;
          warn(p, NOT_FOUND);
        }
      } catch (error) {
        keepStored();
        stats.failed++;
        warn(p, `geocoding failed (${error instanceof Error ? error.message : error}); it will be retried next run`);
      }
    }
  }
  return stats;
}
