/** Conversion between a wall-clock time in an IANA zone and a moment. */

function wallClock(moment: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(moment);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    weekday: part('weekday'),
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
    seconds: part('second'),
  };
}

/** For example "Sunday 2026-12-20 14:05". */
export function localDescription(moment: Date, timeZone: string): string {
  const { weekday, date, time } = wallClock(moment.getTime(), timeZone);
  return `${weekday} ${date} ${time}`;
}

function offset(moment: number, timeZone: string): number {
  const { date, time, seconds } = wallClock(moment, timeZone);
  return Date.parse(`${date}T${time}:${seconds}Z`) - Math.floor(moment / 1000) * 1000;
}

/** "YYYY-MM-DDTHH:MM" as local time in the zone; null if there is no such date. */
export function toMoment(local: string, timeZone: string): Date | null {
  const asUtc = Date.parse(`${local}:00Z`);
  // Date rolls 30 February over to March, so compare with the input.
  if (Number.isNaN(asUtc) || !new Date(asUtc).toISOString().startsWith(local)) return null;
  const first = asUtc - offset(asUtc, timeZone);
  return new Date(asUtc - offset(first, timeZone));
}
