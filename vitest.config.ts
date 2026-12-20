import { defineConfig } from 'vitest/config';

/** Offline unit tests. Database tests have their own config: vitest.db.config.ts. */
export default defineConfig({
  test: { include: ['tests/*.test.ts', 'tests/web/*.test.ts'] },
});
