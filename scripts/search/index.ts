import { createClient } from '@supabase/supabase-js';
import { loadEnv } from '../import/env.js';
import { nominatimClient } from '../import/geocode.js';
import { parseSearchArgs } from './args.js';
import { formatResult, type SearchResult } from './format.js';

async function main() {
  const { location, params, json } = parseSearchArgs(process.argv.slice(2));
  const env = loadEnv();

  let point: { lat: number; lng: number };
  if ('near' in location) {
    const [place] = await nominatimClient(env.NOMINATIM_EMAIL)({ q: location.near });
    if (!place) throw new Error(`Nominatim found no place for "${location.near}".`);
    point = { lat: Number(place.lat), lng: Number(place.lon) };
    // stderr, so that --json output stays clean
    console.error(`Searching near: ${place.display_name} (${point.lat}, ${point.lng})`);
  } else point = location;

  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('search_vets', { p_lat: point.lat, p_lng: point.lng, ...params });
  if (error) throw new Error(`Search failed: ${error.message}`);
  console.log(json ? JSON.stringify(data, null, 2) : formatResult(data as SearchResult));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
