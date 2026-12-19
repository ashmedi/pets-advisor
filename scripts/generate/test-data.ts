import type { SupabaseClient } from '@supabase/supabase-js';

export async function countTestProviders(db: SupabaseClient) {
  const count = async (active: boolean) => {
    const { count, error } = await db
      .from('providers')
      .select('id', { count: 'exact' })
      .eq('is_test', true)
      .eq('is_active', active)
      .limit(1);
    if (error) throw new Error(`Could not count test providers: ${error.message}`);
    return count ?? 0;
  };
  return { active: await count(true), inactive: await count(false) };
}

/** Deletes test providers only. Their opening hours go with them (cascade). */
export async function deleteTestProviders(db: SupabaseClient): Promise<number> {
  const { count, error } = await db.from('providers').delete({ count: 'exact' }).eq('is_test', true);
  if (error) throw new Error(`Could not delete test providers: ${error.message}`);
  return count ?? 0;
}
