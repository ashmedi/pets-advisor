import { describe, expect, it } from 'vitest';
import { previewChanges } from '../scripts/import/apply.js';
import type { ExistingProvider } from '../scripts/import/geocode.js';

const existing = (count: number) =>
  new Map(
    Array.from({ length: count }, (_, i) => [i + 1, { id: i + 1, is_active: true } as ExistingProvider]),
  );
const ids = (...values: number[]) => new Set(values);

describe('previewChanges', () => {
  it('keeps providers whose row was skipped', () => {
    const preview = previewChanges(existing(3), ids(1), ids(2), false);
    expect(preview.keptIds).toEqual([2]);
    expect(preview.deactivatedIds).toEqual([3]);
  });

  it('aborts when more than 50% would be deactivated, unless forced', () => {
    expect(previewChanges(existing(10), ids(1), ids(), false).abortReason).toContain('more than 50%');
    expect(previewChanges(existing(10), ids(1), ids(), true).abortReason).toBeNull();
  });

  it('skips that check below 10 active providers', () => {
    expect(previewChanges(existing(9), ids(1), ids(), false).abortReason).toBeNull();
  });

  it('always aborts with no valid rows', () => {
    expect(previewChanges(existing(3), ids(), ids(), true).abortReason).toBe('no valid rows');
  });
});
