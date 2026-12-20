/** A vet as returned by search_vets. Also used by the cards in the browser. */
import { z } from 'zod';

export const vetSchema = z.object({
  id: z.number(),
  name: z.string(),
  distance_km: z.number(),
  street_address: z.string().nullable(),
  postal_code: z.string().nullable(),
  city: z.string().nullable(),
  latitude: z.number(),
  longitude: z.number(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  booking_url: z.string().nullable(),
  species: z.array(z.string()).nullable(),
  specialties: z.array(z.string()).nullable(),
  is_24h: z.boolean().nullable(),
  accepts_emergencies: z.boolean().nullable(),
  is_open_at_requested_time: z.boolean().nullable(),
  open_until_local: z.string().nullable(),
  hours_on_requested_day: z.string().nullable(),
});

export type Vet = z.infer<typeof vetSchema>;

export const findVetsOutput = z.union([
  z.object({
    error: z.enum(['no_shared_location', 'place_not_found', 'time_in_past', 'invalid_time', 'search_failed']),
  }),
  z.object({
    resolved_place: z.string(),
    time_used: z.string(),
    results: z.array(vetSchema).max(10),
    nearest_outside_radius: vetSchema.nullable(),
  }),
]);

export type FindVetsOutput = z.infer<typeof findVetsOutput>;

/** The text of a reply: what was written after its last search. Anything before is working notes. */
export function replyText(parts: { type: string; text?: string }[]): string {
  const afterSearch = parts.findLastIndex((p) => p.type === 'tool-find_vets') + 1;
  return parts
    .slice(afterSearch)
    .flatMap((p) => (p.type === 'text' && p.text?.trim() ? [p.text.trim()] : []))
    .join('\n');
}
