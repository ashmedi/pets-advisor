/** Server only. Place names to coordinates with Nominatim, cached (spec 6.4). */
import { nominatimClient, type Place as NominatimPlace } from '../../scripts/import/geocode';
import type { Lang } from '../i18n';

export interface Place {
  name: string;
  lat: number;
  lng: number;
}

export interface GeocodeCache {
  /** undefined: not cached. null: cached as not found. */
  getPlace(key: string): Promise<Place | null | undefined>;
  savePlace(key: string, place: Place | null): Promise<void>;
}

export type Geocode = (query: string, lang: Lang) => Promise<Place | null>;
export type Request = (params: Record<string, string>) => Promise<NominatimPlace[]>;

/** Stored coordinates keep about 1 km of precision. */
export const round2 = (value: number) => Math.round(value * 100) / 100;

export function createGeocoder(cache: GeocodeCache, request: Request): Geocode {
  return async (query, lang) => {
    const key = query.trim().toLowerCase();
    const cached = await cache.getPlace(key);
    if (cached !== undefined) return cached;

    const [found] = await request({ q: query.trim(), addressdetails: '1', 'accept-language': lang });
    // Rounded at once, so that a place gives the same result with and without the cache.
    const place = found
      ? { name: found.display_name, lat: round2(Number(found.lat)), lng: round2(Number(found.lon)) }
      : null;
    await cache.savePlace(key, place);
    return place;
  };
}

let client: ReturnType<typeof nominatimClient> | undefined;
let queue: Promise<unknown> = Promise.resolve();

/** One client per server instance; requests wait their turn, at most one per second. */
export const nominatim: Request = (params) => {
  const email = process.env.NOMINATIM_EMAIL;
  if (!email) throw new Error('NOMINATIM_EMAIL must be set');
  client ??= nominatimClient(email);
  const result = queue.then(() => client!(params));
  queue = result.catch(() => {});
  return result;
};
