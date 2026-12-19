import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from '../import/env.js';
import { countTestProviders, deleteTestProviders } from './test-data.js';

async function main() {
  const { values } = parseArgs({ options: { yes: { type: 'boolean', default: false } } });
  const env = loadEnv();
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

  const { active, inactive } = await countTestProviders(db);
  console.log(`Test providers: ${active + inactive} (${active} active, ${inactive} inactive)`);
  if (!values.yes) {
    console.log('Nothing was changed. To delete them, run: npm run test-data:clean -- --yes');
    return;
  }
  console.log(`Deleted test providers: ${await deleteTestProviders(db)}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
