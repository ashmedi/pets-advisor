import { parseArgs } from 'node:util';

export const USAGE = 'Usage: npm run search -- (--lat <n> --lng <n> | --near "<place>") [options]. See README.md.';

export interface SearchArgs {
  location: { lat: number; lng: number } | { near: string };
  /** Parameters of search_vets other than the location. */
  params: Record<string, unknown>;
  json: boolean;
}

const VALUE_OPTIONS = [
  'lat', 'lng', 'near', 'open-at', 'tz', 'species', 'specialties', 'languages', 'home-visits', 'limit',
  'max-radius-km',
];

/** "--lng -0.12" → "--lng=-0.12", which parseArgs would otherwise reject as ambiguous. */
function joinNegativeValues(argv: string[]): string[] {
  const out: string[] = [];
  for (const arg of argv) {
    const previous = out.at(-1);
    if (/^-\d/.test(arg) && previous?.startsWith('--') && VALUE_OPTIONS.includes(previous.slice(2))) {
      out[out.length - 1] = `${previous}=${arg}`;
    } else out.push(arg);
  }
  return out;
}

const DATE_TIME = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

/** Offset of a time zone from UTC at a given instant, in milliseconds. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
      .formatToParts(instant)
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>;
  const local = Date.UTC(parts.year!, parts.month! - 1, parts.day, parts.hour, parts.minute, parts.second);
  return local - Math.floor(instant / 1000) * 1000;
}

/** Turns --open-at (with --tz when it has no offset) into an ISO moment in UTC. */
export function toMoment(text: string, timeZone: string | undefined): string {
  const match = DATE_TIME.exec(text);
  const [, minutes, seconds = ':00', offset] = match ?? [];
  const asUtc = Date.parse(`${minutes}${seconds}Z`);
  // Date.parse rolls 30 February over to March, so compare with the input.
  if (!match || Number.isNaN(asUtc) || !new Date(asUtc).toISOString().startsWith(minutes!)) {
    throw new Error(`Invalid --open-at "${text}". Use for example 2026-12-20T18:00+01:00.`);
  }
  if (offset) {
    const moment = Date.parse(text);
    if (Number.isNaN(moment)) throw new Error(`Invalid offset in --open-at "${text}".`);
    return new Date(moment).toISOString();
  }

  if (!timeZone) throw new Error('--open-at has no offset, so --tz is required, for example --tz Europe/Warsaw.');
  const day = 24 * 60 * 60 * 1000;
  let candidates: number[];
  try {
    // Try the offsets in force around that day; keep the moments that show the requested local time.
    const offsets = new Set([-day, 0, day].map((d) => offsetAt(asUtc + d, timeZone)));
    candidates = [...offsets].map((o) => asUtc - o).filter((t) => t + offsetAt(t, timeZone) === asUtc);
  } catch {
    throw new Error(`Unknown time zone "${timeZone}".`);
  }
  if (candidates.length !== 1) {
    const problem = candidates.length === 0 ? 'does not exist' : 'happens twice';
    throw new Error(`"${text}" ${problem} in ${timeZone} because of daylight saving time. Add an offset.`);
  }
  return new Date(candidates[0]!).toISOString();
}

export function parseSearchArgs(argv: string[], now = new Date()): SearchArgs {
  const { values } = parseArgs({
    args: joinNegativeValues(argv),
    options: {
      ...Object.fromEntries(VALUE_OPTIONS.map((name) => [name, { type: 'string' as const }])),
      'open-now': { type: 'boolean' },
      emergency: { type: 'boolean' },
      'include-test': { type: 'boolean' },
      json: { type: 'boolean' },
    },
  });
  const flags = values as Record<string, string | boolean | undefined>;
  const text = (name: string) => flags[name] as string | undefined;

  const number = (name: string) => {
    const value = text(name)!;
    if (value.trim() === '' || !Number.isFinite(Number(value))) throw new Error(`--${name} "${value}" is not a number.`);
    return Number(value);
  };
  const list = (name: string) =>
    text(name)!.split(/[,;\s]+/).filter((v) => v !== '').map((v) => v.toLowerCase());

  const near = text('near');
  const hasPoint = flags.lat !== undefined || flags.lng !== undefined;
  if (near !== undefined && hasPoint) throw new Error(`Use either --near or --lat and --lng.\n${USAGE}`);
  if (near === undefined && (flags.lat === undefined || flags.lng === undefined)) throw new Error(USAGE);
  if (near !== undefined && near.trim() === '') throw new Error('--near is empty.');

  if (flags.emergency) {
    const conflicting = ['open-at', 'open-now', 'specialties'].filter((name) => flags[name] !== undefined);
    if (conflicting.length > 0) {
      throw new Error(`--emergency cannot be combined with ${conflicting.map((c) => `--${c}`).join(', ')}.`);
    }
  }
  if (flags['open-at'] !== undefined && flags['open-now']) throw new Error('Use either --open-at or --open-now.');

  const params: Record<string, unknown> = {};
  if (flags.emergency) params.p_mode = 'emergency';
  if (flags['open-at'] !== undefined) params.p_open_at = toMoment(text('open-at')!, text('tz'));
  if (flags['open-now']) params.p_open_at = now.toISOString();
  for (const name of ['species', 'specialties', 'languages']) {
    if (flags[name] !== undefined) params[`p_${name}`] = list(name);
  }
  const homeVisits = text('home-visits')?.toLowerCase();
  if (homeVisits !== undefined) {
    if (homeVisits !== 'yes' && homeVisits !== 'no') throw new Error('--home-visits must be yes or no.');
    params.p_home_visits = homeVisits === 'yes';
  }
  if (flags.limit !== undefined) params.p_limit = number('limit');
  if (flags['max-radius-km'] !== undefined) params.p_max_radius_km = number('max-radius-km');
  if (flags['include-test']) params.p_include_test = true;

  return {
    location: near !== undefined ? { near } : { lat: number('lat'), lng: number('lng') },
    params,
    json: flags.json === true,
  };
}
