import { describe, expect, it } from 'vitest';
import { parseDay } from '../scripts/import/hours.js';

const range = (weekday: number, opens_at: string, closes_at: string) => ({ weekday, opens_at, closes_at });

describe('parseDay', () => {
  it('parses a single range', () => {
    expect(parseDay('08:00-16:00', 1)).toEqual({ hours: [range(1, '08:00', '16:00')] });
  });

  it('parses two ranges, with spaces around separators', () => {
    expect(parseDay('08:00 - 12:00 , 14:00-18:00', 2)).toEqual({
      hours: [range(2, '08:00', '12:00'), range(2, '14:00', '18:00')],
    });
  });

  it('accepts ranges that only touch', () => {
    expect(parseDay('08:00-12:00,12:00-14:00', 2).hours).toHaveLength(2);
  });

  it('stores nothing for closed or empty, without a problem', () => {
    expect(parseDay('closed', 1)).toEqual({ hours: [] });
    expect(parseDay('Closed', 1)).toEqual({ hours: [] });
    expect(parseDay(null, 1)).toEqual({ hours: [] });
  });

  it('parses open all day', () => {
    expect(parseDay('00:00-24:00', 3)).toEqual({ hours: [range(3, '00:00', '24:00')] });
  });

  it('splits an overnight range into two days', () => {
    expect(parseDay('20:00-02:00', 1)).toEqual({ hours: [range(1, '20:00', '24:00'), range(2, '00:00', '02:00')] });
  });

  it('wraps Sunday night to Monday', () => {
    expect(parseDay('20:00-02:00', 7)).toEqual({ hours: [range(7, '20:00', '24:00'), range(1, '00:00', '02:00')] });
  });

  it('does not create an empty row when closing at 00:00', () => {
    expect(parseDay('20:00-00:00', 1)).toEqual({ hours: [range(1, '20:00', '24:00')] });
  });

  it.each(['8-16', '08:00', '24:00-02:00', '08:00-24:30', '08:00-25:00', '08:60-10:00', '08:00-08:00', '08:00-12:00,', 'open'])(
    'rejects %s',
    (cell) => {
      const result = parseDay(cell, 1);
      expect(result.hours).toEqual([]);
      expect(result.problem).toBeDefined();
    },
  );

  it.each(['08:00-12:00,11:00-14:00', '14:00-18:00,08:00-15:00', '20:00-02:00,23:00-23:30'])(
    'rejects overlapping ranges %s',
    (cell) => {
      const result = parseDay(cell, 1);
      expect(result.hours).toEqual([]);
      expect(result.problem).toContain('overlapping');
    },
  );
});
