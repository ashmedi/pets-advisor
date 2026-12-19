import dotenv from 'dotenv';
import { z } from 'zod';

/** Loads .env.local and fails with a clear message when a variable is missing. */
export function loadEnv() {
  dotenv.config({ path: '.env.local', quiet: true });
  const required = z.string({ error: 'is missing' }).trim().min(1, 'is empty');
  const result = z
    .object({ SUPABASE_URL: required, SUPABASE_SECRET_KEY: required, NOMINATIM_EMAIL: required })
    .safeParse(process.env);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`);
    throw new Error(`Check .env.local: ${problems.join(', ')}`);
  }
  return result.data;
}
