export interface OpeningHours {
  /** 1 = Monday … 7 = Sunday */
  weekday: number;
  opens_at: string;
  closes_at: string;
}

export interface DayResult {
  hours: OpeningHours[];
  /** Set when the cell is invalid; nothing is stored for the day then. */
  problem?: string;
}

const RANGE = /^([01]\d|2[0-3]):([0-5]\d)\s*-\s*(?:([01]\d|2[0-3]):([0-5]\d)|(24):(00))$/;
const DAY_END = 24 * 60;

const format = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export function parseDay(cell: string | null, weekday: number): DayResult {
  if (cell === null || cell.toLowerCase() === 'closed') return { hours: [] };

  const ranges: { start: number; end: number }[] = [];
  for (const part of cell.split(',')) {
    const m = RANGE.exec(part.trim());
    if (!m) return { hours: [], problem: `invalid opening hours "${cell}"` };
    const start = Number(m[1]) * 60 + Number(m[2]);
    let end = Number(m[3] ?? m[5]) * 60 + Number(m[4] ?? m[6]);
    if (end === start) return { hours: [], problem: `opening and closing time are the same in "${cell}"` };
    if (end < start) end += DAY_END; // overnight
    ranges.push({ start, end });
  }

  ranges.sort((a, b) => a.start - b.start);
  if (ranges.some((r, i) => i > 0 && r.start < ranges[i - 1]!.end)) {
    return { hours: [], problem: `overlapping opening hours "${cell}"` };
  }

  const hours: OpeningHours[] = [];
  for (const { start, end } of ranges) {
    hours.push({ weekday, opens_at: format(start), closes_at: format(Math.min(end, DAY_END)) });
    if (end > DAY_END) {
      hours.push({ weekday: (weekday % 7) + 1, opens_at: '00:00', closes_at: format(end - DAY_END) });
    }
  }
  return { hours };
}
