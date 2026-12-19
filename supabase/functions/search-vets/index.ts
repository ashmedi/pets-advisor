// Supabase Edge Function (Deno). The logic is in handler.ts.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createHandler } from './handler.ts';

// Supabase provides these. The legacy service_role key is the fallback for older projects.
const secretKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
const secretKey = secretKeys ? JSON.parse(secretKeys).default : Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

const db = createClient(Deno.env.get('SUPABASE_URL')!, secretKey, { auth: { persistSession: false } });

Deno.serve(
  createHandler({
    apiKey: Deno.env.get('SEARCH_API_KEY'),
    search: async (params) => await db.rpc('search_vets', params),
  }),
);
