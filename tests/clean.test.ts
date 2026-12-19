import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { deleteTestProviders } from '../scripts/generate/test-data.js';

describe('deleteTestProviders', () => {
  it('deletes only providers where is_test is true', async () => {
    const calls: unknown[][] = [];
    const db = {
      from: (table: string) => ({
        delete: () => ({
          eq: async (column: string, value: unknown) => {
            calls.push([table, column, value]);
            return { count: 3, error: null };
          },
        }),
      }),
    } as unknown as SupabaseClient;

    expect(await deleteTestProviders(db)).toBe(3);
    expect(calls).toEqual([['providers', 'is_test', true]]);
  });
});
