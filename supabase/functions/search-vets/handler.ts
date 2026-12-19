/**
 * Request handling of the search-vets endpoint. No imports, so it runs both in Deno and in the
 * unit tests. Contract: docs/specs/iteration-2b-search-endpoint.md.
 */

export interface SearchError {
  code?: string;
  message: string;
}

export interface Dependencies {
  /** The key callers must send. Requests are refused while it is not set. */
  apiKey: string | undefined;
  search: (params: Record<string, unknown>) => Promise<{ data: unknown; error: SearchError | null }>;
  now?: () => Date;
}

class BadRequest extends Error {}

const PARAMETERS = [
  'lat', 'lng', 'mode', 'open_at', 'open_now', 'species', 'specialties', 'languages', 'home_visits', 'limit',
  'max_radius_km', 'include_test',
];
/** A date-time with an explicit offset. The time zone is never guessed. */
const MOMENT = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** Compares digests, so the time taken does not reveal how much of the key matched. */
async function sameKey(given: string, expected: string): Promise<boolean> {
  const digest = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return a.reduce((difference, byte, i) => difference | (byte ^ b[i]!), 0) === 0;
}

/** Turns the query string into the parameters of the search_vets database function. */
export function toSearchParams(query: URLSearchParams, now: Date): Record<string, unknown> {
  for (const name of new Set(query.keys())) {
    if (!PARAMETERS.includes(name)) throw new BadRequest(`unknown parameter "${name}"`);
    if (query.getAll(name).length > 1) throw new BadRequest(`parameter "${name}" is given more than once`);
  }

  const number = (name: string) => {
    const text = query.get(name);
    if (text === null || text.trim() === '' || !Number.isFinite(Number(text))) {
      throw new BadRequest(`${name} must be a number`);
    }
    return Number(text);
  };
  const flag = (name: string, yes: string, no: string) => {
    const text = query.get(name)?.toLowerCase();
    if (text === undefined) return undefined;
    if (text !== yes && text !== no) throw new BadRequest(`${name} must be ${yes} or ${no}`);
    return text === yes;
  };

  const params: Record<string, unknown> = { p_lat: number('lat'), p_lng: number('lng') };

  const mode = query.get('mode');
  if (mode !== null) params.p_mode = mode; // the database rejects unknown modes

  const openAt = query.get('open_at');
  const openNow = flag('open_now', 'true', 'false');
  if (mode === 'emergency' && (openAt !== null || openNow || query.has('specialties'))) {
    throw new BadRequest('mode=emergency cannot be combined with open_at, open_now or specialties');
  }
  if (openAt !== null) {
    if (openNow) throw new BadRequest('use either open_at or open_now');
    const date = MOMENT.exec(openAt)?.[1];
    const day = new Date(`${date}T00:00:00Z`);
    // new Date() rolls 30 February over to March, so compare with the input.
    if (!date || Number.isNaN(day.getTime()) || !day.toISOString().startsWith(date) ||
        Number.isNaN(Date.parse(openAt))) {
      throw new BadRequest('open_at must be a date-time with an offset, for example 2026-12-20T18:00+01:00 ' +
        '(write + as %2B in a URL)');
    }
    params.p_open_at = openAt;
  }
  if (openNow) params.p_open_at = now.toISOString();

  for (const name of ['species', 'specialties', 'languages']) {
    const text = query.get(name);
    if (text !== null) params[`p_${name}`] = text.split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
  }
  const homeVisits = flag('home_visits', 'yes', 'no');
  if (homeVisits !== undefined) params.p_home_visits = homeVisits;
  if (query.has('limit')) {
    const limit = number('limit');
    if (!Number.isInteger(limit)) throw new BadRequest('limit must be a whole number');
    params.p_limit = limit;
  }
  if (query.has('max_radius_km')) params.p_max_radius_km = number('max_radius_km');
  if (flag('include_test', 'true', 'false')) params.p_include_test = true;
  return params;
}

export function createHandler({ apiKey, search, now = () => new Date() }: Dependencies) {
  return async (request: Request): Promise<Response> => {
    if (!apiKey) return reply(500, { error: 'the endpoint is not configured' });
    if (!(await sameKey(request.headers.get('x-api-key') ?? '', apiKey))) {
      return reply(401, { error: 'missing or wrong x-api-key header' });
    }
    if (request.method !== 'GET') return reply(405, { error: 'use GET' });

    let params: Record<string, unknown>;
    try {
      params = toSearchParams(new URL(request.url).searchParams, now());
    } catch (error) {
      if (error instanceof BadRequest) return reply(400, { error: error.message });
      throw error;
    }

    const { data, error } = await search(params);
    if (!error) return reply(200, data);
    // P0001 is raised by search_vets itself for invalid input; its message is safe to show.
    if (error.code === 'P0001') return reply(400, { error: error.message });
    console.error('search_vets failed:', error.code, error.message);
    return reply(500, { error: 'search failed' });
  };
}
