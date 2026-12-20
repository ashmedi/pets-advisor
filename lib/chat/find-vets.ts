/** Server only. The find_vets tool (spec 6.2). */
import { tool } from 'ai';
import { z } from 'zod';
import type { Lang } from '../i18n';
import type { Geocode } from './geocode';
import { localDescription, toMoment } from './time';
import { findVetsOutput, type FindVetsOutput, type Vet } from './vets';

const SPECIES = ['dog', 'cat', 'rabbit', 'rodent', 'ferret', 'bird', 'reptile', 'fish', 'other_exotic'] as const;
const SPECIALTIES = [
  'general_practice', 'surgery', 'internal_medicine', 'dermatology', 'dentistry', 'cardiology',
  'orthopedics', 'ophthalmology', 'oncology', 'neurology', 'diagnostic_imaging', 'exotic_animals',
] as const;
const PAST_TOLERANCE_MS = 15 * 60 * 1000;

export const findVetsInput = z.object({
  location: z
    .discriminatedUnion('source', [
      z.object({ source: z.literal('shared') }),
      z.object({ source: z.literal('place'), query: z.string().trim().min(1).max(200) }),
    ])
    .describe(
      'Use source "shared" only when the user has shared their location. Otherwise pass the place the user ' +
        'named, as they wrote it (e.g. "Kazimierz, Kraków").',
    ),
  species: z.array(z.enum(SPECIES)).optional().describe('The animal(s) needing care, mapped to the allowed values.'),
  specialties: z
    .array(z.enum(SPECIALTIES))
    .optional()
    .describe('Only if the user asked for a specific kind of specialist. Never infer a specialty from symptoms.'),
  languages: z
    .array(z.string().regex(/^[a-z]{2}$/))
    .optional()
    .describe('2-letter codes. Only if the user asked for a vet speaking a language.'),
  home_visits: z.boolean().optional().describe('Only if the user asked for a home visit.'),
  time: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('now') }),
      z.object({ kind: z.literal('at'), local: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/) }),
      z.object({ kind: z.literal('any') }),
    ])
    .describe(
      '"now" if the user needs a vet now or gave no time. "at" for a specific time, as YYYY-MM-DDTHH:MM in the ' +
        "user's local time. \"any\" to list vets regardless of hours.",
    ),
});

export type FindVetsInput = z.infer<typeof findVetsInput>;

export interface FindVetsContext {
  lang: Lang;
  timezone: string;
  location?: { lat: number; lng: number };
  testMode: boolean;
  geocode: Geocode;
  /** Calls the search_vets database function. */
  search(params: Record<string, unknown>): Promise<unknown>;
  now(): Date;
}

export async function findVets(input: FindVetsInput, context: FindVetsContext): Promise<FindVetsOutput> {
  const { location, time } = input;
  const now = context.now();

  let openAt: Date | null = null;
  if (time.kind === 'now') openAt = now;
  if (time.kind === 'at') {
    openAt = toMoment(time.local, context.timezone);
    if (!openAt) return { error: 'invalid_time' };
    if (openAt.getTime() < now.getTime() - PAST_TOLERANCE_MS) return { error: 'time_in_past' };
  }

  try {
    let point: { lat: number; lng: number };
    let resolved = 'shared location';
    if (location.source === 'shared') {
      if (!context.location) return { error: 'no_shared_location' };
      point = context.location;
    } else {
      const place = await context.geocode(location.query, context.lang);
      if (!place) return { error: 'place_not_found' };
      point = place;
      resolved = place.name;
    }

    const found = await context.search({
      p_lat: point.lat,
      p_lng: point.lng,
      p_mode: 'standard',
      p_open_at: openAt?.toISOString() ?? null,
      p_species: input.species ?? [],
      p_specialties: input.specialties ?? [],
      p_home_visits: input.home_visits ?? null,
      p_languages: input.languages ?? [],
      p_limit: 3,
      p_max_radius_km: 50,
      p_include_test: context.testMode,
    });
    const time_used =
      openAt === null ? 'any time' : `${time.kind === 'now' ? 'now, ' : ''}${localDescription(openAt, context.timezone)}`;
    // Parsing drops the fields the chat does not need, including the searched coordinates.
    return findVetsOutput.parse({ ...(found as object), resolved_place: resolved, time_used });
  } catch (error) {
    console.error(error);
    return { error: 'search_failed' };
  }
}

/** What the model sees: no phones, URLs or addresses, because the cards show them. */
export function forModel(output: FindVetsOutput) {
  if ('error' in output) return output;
  const brief = (v: Vet) => ({
    id: v.id,
    name: v.name,
    distance_km: v.distance_km,
    city: v.city,
    is_open_at_requested_time: v.is_open_at_requested_time,
    open_until_local: v.open_until_local,
    hours_on_requested_day: v.hours_on_requested_day,
    is_24h: v.is_24h,
    accepts_emergencies: v.accepts_emergencies,
  });
  return {
    resolved_place: output.resolved_place,
    time_used: output.time_used,
    results: output.results.map(brief),
    nearest_outside_radius: output.nearest_outside_radius && brief(output.nearest_outside_radius),
  };
}

/** What is stored: vet ids, distances and the error code only. */
export function forStorage(output: FindVetsOutput) {
  if ('error' in output) return output;
  const brief = (v: Vet) => ({ id: v.id, distance_km: v.distance_km });
  return {
    results: output.results.map(brief),
    nearest_outside_radius: output.nearest_outside_radius && brief(output.nearest_outside_radius),
  };
}

export const findVetsTool = (context: FindVetsContext) =>
  tool({
    description: 'Search the PetsAdvisor database for vets near a place. The user sees the results as cards.',
    inputSchema: findVetsInput,
    execute: (input) => findVets(input, context),
    toModelOutput: ({ output }) => ({ type: 'json', value: forModel(output) }),
  });
