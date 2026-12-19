import { describe, expect, it } from 'vitest';
import {
  isHttpUrl,
  normalizePhone,
  parseMultiSelect,
  parseProvider,
  parseRows,
  parseYesNo,
} from '../scripts/import/parse-provider.js';
import { COLUMNS, type Column, type SheetRow } from '../scripts/import/read-workbook.js';

function cells(values: Partial<Record<Column, string>> = {}): Record<Column, string | null> {
  const empty = Object.fromEntries(COLUMNS.map((c) => [c, null])) as Record<Column, string | null>;
  return {
    ...empty,
    id: '1',
    type: 'groomer',
    name: 'Test',
    country: 'pl',
    city: 'Testowo',
    timezone: 'Europe/Warsaw',
    ...values,
  };
}

const row = (rowNumber: number, values: Partial<Record<Column, string>> = {}): SheetRow => ({
  rowNumber,
  cells: cells(values),
});

describe('multi-select', () => {
  const allowed = (v: string) => ['cat', 'rabbit'].includes(v);

  it.each(['cat, rabbit', 'cat;rabbit'])('splits "%s"', (text) => {
    expect(parseMultiSelect(text, allowed)).toEqual({ values: ['cat', 'rabbit'], unknown: [] });
  });

  it('lowercases and removes duplicates', () => {
    expect(parseMultiSelect('Cat, cat', allowed)).toEqual({ values: ['cat'], unknown: [] });
  });

  it('drops an unknown value with a warning naming it', () => {
    const { provider, warnings } = parseProvider(cells({ species: 'cat, dragon' }));
    expect(provider?.species).toEqual(['cat']);
    expect(warnings).toEqual(['species: unknown value "dragon"']);
  });
});

describe('yes/no', () => {
  it('reads yes, No and empty', () => {
    expect(parseYesNo('yes')).toBe(true);
    expect(parseYesNo('No')).toBe(false);
    expect(parseYesNo(null)).toBeNull();
  });

  it('stores null and warns for an invalid value', () => {
    const { provider, warnings } = parseProvider(cells({ is_24h: 'maybe' }));
    expect(provider?.is_24h).toBeNull();
    expect(warnings).toEqual(['is_24h "maybe" is not yes or no']);
  });
});

describe('phone', () => {
  it('strips separators', () => {
    expect(normalizePhone('+48 (12) 345-67.89')).toBe('+48123456789');
  });

  it.each(['123456789', '+0123456789', '+48 12', '+1234567890123456', 'call us'])('rejects "%s"', (text) => {
    expect(normalizePhone(text)).toBeNull();
  });
});

describe('URL', () => {
  it('accepts http and https', () => {
    expect(isHttpUrl('http://example.com')).toBe(true);
    expect(isHttpUrl('https://example.com/a?b=1')).toBe(true);
  });

  it.each(['[link do profilu na vetloove]', 'www.example.com', 'ftp://example.com', 'mailto:a@b.pl'])(
    'rejects "%s"',
    (text) => {
      expect(isHttpUrl(text)).toBe(false);
    },
  );

  it('stores null and warns for the placeholder', () => {
    const { provider, warnings } = parseProvider(cells({ profile_url: '[link do profilu na vetloove]' }));
    expect(provider?.profile_url).toBeNull();
    expect(warnings).toHaveLength(1);
  });
});

describe('required fields and ids', () => {
  it.each(['id', 'type', 'name', 'country', 'city', 'timezone'] as const)('%s is required', (column) => {
    const result = parseRows([{ rowNumber: 2, cells: { ...cells(), [column]: null } }]);
    expect(result.providers).toEqual([]);
    expect(result.rowsSkipped).toBe(1);
    expect(result.errors.map((e) => e.message)).toEqual([`${column} is missing`]);
  });

  it('gives errors on every row with a duplicate id, treating 1.0 as 1', () => {
    const result = parseRows([row(2), row(3, { id: '1.0' }), row(4, { id: '2' })]);
    expect(result.providers.map((p) => p.provider.id)).toEqual([2]);
    expect(result.errors.map((e) => e.row)).toEqual([2, 3]);
    expect(result.skippedIds).toEqual([1, 1]);
  });

  it('rejects an invalid country and time zone', () => {
    const { provider, errors } = parseProvider(cells({ country: 'Poland', timezone: 'Mars/Base' }));
    expect(provider).toBeNull();
    expect(errors).toHaveLength(2);
  });

  it('nulls both coordinates when only one is present', () => {
    const { provider, warnings } = parseProvider(cells({ latitude: '52.1' }));
    expect(provider).toMatchObject({ latitude: null, longitude: null, location_source: null });
    expect(warnings).toHaveLength(1);
  });
});
