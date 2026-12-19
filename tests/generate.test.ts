import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { CITIES } from '../scripts/generate/cities.js';
import { generate } from '../scripts/generate/generate.js';
import { toWorkbook } from '../scripts/generate/output.js';
import { parseRows } from '../scripts/import/parse-provider.js';
import { readSheet } from '../scripts/import/read-workbook.js';

const options = { count: 500, seed: 42, vetShare: 0.8, broken: 0, today: new Date(2026, 11, 19) };

/** Writes real .xlsx bytes and reads them back with the importer's own code. */
async function importParse(rows: ReturnType<typeof generate>['rows']) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await toWorkbook(rows).xlsx.writeBuffer());
  return parseRows(readSheet(workbook).rows);
}

describe('generator', () => {
  it('gives identical cells for the same seed and options', () => {
    const run = () => generate({ ...options, broken: 13 });
    expect(run()).toEqual(run());
    expect(generate({ ...options, seed: 1 }).rows).not.toEqual(generate(options).rows);
  });

  it('respects count and vet share, and numbers ids from 900001', () => {
    const { rows } = generate(options);
    expect(rows).toHaveLength(500);
    expect(rows.filter((r) => r.type === 'vet')).toHaveLength(400);
    expect(rows.map((r) => r.id)).toEqual(rows.map((_, i) => 900001 + i));
  });

  it('produces valid rows with only the allowed warnings', async () => {
    const parsed = await importParse(generate(options).rows);
    expect(parsed.errors).toEqual([]);
    expect(parsed.providers).toHaveLength(500);
    const allowed = ['vet without phone', 'vet without opening hours', 'no street_address, so no coordinates'];
    for (const warning of parsed.warnings) expect(allowed).toContain(warning.message);
    for (const { provider } of parsed.providers) {
      expect(provider.location_source).toBe(provider.type === 'pet_sitter' ? null : 'sheet');
    }
  });

  it('gives each broken row exactly the listed result', async () => {
    const { rows, expected } = generate({ ...options, count: 20, broken: 13 });
    const parsed = await importParse(rows);
    const messages = (issues: typeof parsed.errors, row: number) =>
      issues.filter((i) => i.row === row).map((i) => i.message);

    const results = [
      [/^name is missing$/],
      [/not a 2-letter code/],
      [/not a valid time zone/],
      [/^type "doctor"/, /is used on rows/], // also the target of the duplicate
      [/^id "abc"/],
      [/is used on rows/],
      [/requires a "\[TEST\] " name prefix/],
      [/^phone "123"/, /^vet without phone$/], // the dropped phone also leaves the vet incomplete
      [/^hours_mon: invalid/],
      [/^hours_tue: overlapping/],
      [/unknown value "dragon"/],
      [/^website /],
      [/^latitude .* ignored/],
    ];
    expect(expected).toHaveLength(13);
    expected.forEach((entry, i) => {
      const errors = messages(parsed.errors, entry.row);
      const warnings = messages(parsed.warnings, entry.row);
      const [actual, none] = entry.expected === 'error' ? [errors, warnings] : [warnings, errors];
      expect(none, entry.defect).toEqual([]);
      expect(actual, entry.defect).toHaveLength(results[i]!.length);
      results[i]!.forEach((pattern, j) => expect(actual[j], entry.defect).toMatch(pattern));
    });
    expect(parsed.providers).toHaveLength(26);
  });

  it('uses only fake contact details', () => {
    for (const row of generate({ ...options, broken: 7 }).rows) {
      const code = CITIES.find((c) => c.city === row.city)!.phoneCountryCode;
      if (row.phone !== null) expect(String(row.phone)).toMatch(new RegExp(`^\\+${code}000\\d+$`));
      if (row.phone !== null) expect(String(row.phone).length - 1).toBeGreaterThanOrEqual(11);
      expect(String(row.email)).toMatch(/^[a-z0-9-]+@example\.com$/);
      for (const url of [row.website, row.profile_url, row.booking_url]) {
        if (url !== null) expect(new URL(String(url)).hostname).toMatch(/(^|\.)example\.com$/);
      }
    }
  });

  it('places providers within the city radius', () => {
    for (const row of generate(options).rows.filter((r) => r.latitude !== null)) {
      const city = CITIES.find((c) => c.city === row.city)!;
      const north = (Number(row.latitude) - city.lat) * 111.32;
      const east = (Number(row.longitude) - city.lng) * 111.32 * Math.cos((city.lat * Math.PI) / 180);
      expect(Math.hypot(north, east)).toBeLessThanOrEqual(city.radiusKm + 0.01);
    }
  });
});
