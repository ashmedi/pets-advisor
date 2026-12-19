import { defineConfig } from 'vitest/config';

/** Tests against the Supabase project in .env.local. */
export default defineConfig({
  test: { include: ['tests/db/**/*.test.ts'], fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 },
});
