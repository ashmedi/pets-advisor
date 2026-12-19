export interface Vet {
  name: string;
  distance_km: number;
  city: string;
  timezone: string;
  phone: string | null;
  is_24h: boolean | null;
  accepts_emergencies: boolean | null;
  open_until_local: string | null;
  hours_on_requested_day: string | null;
}

export interface SearchResult {
  query: { open_at: string | null; mode: string; max_radius_km: number };
  results: Vet[];
  nearest_outside_radius: Vet | null;
}

/** "19:00", "24:00" or "02:00 next day", relative to the requested day in the vet's time zone. */
function openUntil(vet: Vet, moment: Date): string {
  if (vet.open_until_local === null) return '-';
  const [date, time] = vet.open_until_local.split('T') as [string, string];
  const requested = new Intl.DateTimeFormat('en-CA', {
    timeZone: vet.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(moment);
  const clock = time.slice(0, 5);
  if (date === requested) return clock;
  return clock === '00:00' ? '24:00' : `${clock} next day`;
}

export function formatResult(result: SearchResult, now = new Date()): string {
  const { results, nearest_outside_radius: nearest, query } = result;
  if (results.length === 0) {
    return nearest
      ? `No match within ${query.max_radius_km} km. Nearest match: ${nearest.name}, ${nearest.distance_km} km.`
      : 'No matching vets found.';
  }

  const moment = query.open_at ? new Date(query.open_at) : now;
  const rows = [
    ['#', 'Name', 'Distance', 'City', 'Open until', 'Hours that day', 'Phone', 'Flags'],
    ...results.map((vet, i) => [
      String(i + 1),
      vet.name,
      `${vet.distance_km} km`,
      vet.city,
      openUntil(vet, moment),
      vet.hours_on_requested_day ?? '-',
      vet.phone ?? '-',
      [vet.is_24h && '24h', vet.accepts_emergencies && 'emergency'].filter(Boolean).join(', '),
    ]),
  ];
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((r) => r[column]!.length)));
  return rows.map((r) => r.map((cell, i) => cell.padEnd(widths[i]!)).join('  ').trimEnd()).join('\n');
}
