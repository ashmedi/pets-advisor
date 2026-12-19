import { describe, expect, it } from 'vitest';
import { previewChanges } from '../scripts/import/apply.js';
import { geocodeMode, type ExistingProvider } from '../scripts/import/geocode.js';
import { parseProvider } from '../scripts/import/parse-provider.js';
import { COLUMNS, type Column } from '../scripts/import/read-workbook.js';
import { fileScope } from '../scripts/import/scope.js';

const errorsFor = (id: string, name: string) => {
  const cells = Object.fromEntries(COLUMNS.map((c) => [c, null])) as Record<Column, string | null>;
  const values = { id, name, type: 'groomer', country: 'PL', city: 'Testowo', timezone: 'Europe/Warsaw' };
  return parseProvider({ ...cells, ...values }).errors;
};

describe('test id range and name prefix', () => {
  it('requires the prefix from id 900000', () => {
    expect(errorsFor('900000', 'Salon')).toEqual(['test id range requires a "[TEST] " name prefix']);
    expect(errorsFor('900000', '[TEST]Salon')).toHaveLength(1);
    expect(errorsFor('900000', '[TEST] Salon')).toEqual([]);
  });

  it('forbids the prefix below 900000', () => {
    expect(errorsFor('899999', '[TEST] Salon')).toHaveLength(1);
    expect(errorsFor('899999', '[TEST]Salon')).toHaveLength(1);
    expect(errorsFor('899999', 'Salon')).toEqual([]);
  });
});

describe('geocoding by scope', () => {
  it('never calls Nominatim for a test file', () => {
    expect(geocodeMode('test', false, false)).toBe('no-geocode');
    expect(geocodeMode('test', true, false)).toBe('no-geocode');
    expect(geocodeMode('real', false, false)).toBe('geocode');
    expect(geocodeMode('real', true, false)).toBe('dry-run');
  });
});

describe('scope', () => {
  const existing = new Map(
    [...Array.from({ length: 10 }, (_, i) => i + 1), ...Array.from({ length: 10 }, (_, i) => 900001 + i)].map(
      (id) => [id, { id, is_active: true } as ExistingProvider],
    ),
  );

  it('follows the ids of the valid rows', () => {
    expect(fileScope([1, 2])).toBe('real');
    expect(fileScope([900000])).toBe('test');
    expect(fileScope([1, 900000])).toBe('mixed');
    expect(fileScope([])).toBe('none');
  });

  it('never deactivates real providers from a test file', () => {
    const preview = previewChanges(existing, new Set([900001, 900002, 900003, 900004, 900005]), new Set(), false);
    expect(preview.scope).toBe('test');
    expect(preview.deactivatedIds).toEqual([900006, 900007, 900008, 900009, 900010]);
    expect(preview.abortReason).toBeNull();
  });

  it('applies the 50% check within the scope only', () => {
    const preview = previewChanges(existing, new Set([1, 2, 3, 4]), new Set(), false);
    expect(preview.abortReason).toContain('6 of 10');
  });

  it('refuses a mixed file, even with --force', () => {
    const preview = previewChanges(existing, new Set([1, 900001]), new Set(), true);
    expect(preview.abortReason).toBe('File mixes real and test providers. Import them separately.');
    expect(preview.deactivatedIds).toEqual([]);
  });
});
