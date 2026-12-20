/** Server only: uses the Supabase secret key. */
import { createClient } from '@supabase/supabase-js';
import { modelSettings } from '../ai/model';
import type { FindVetsContext } from './find-vets';
import { round2, type GeocodeCache } from './geocode';
import type { ChatStore } from './handle';

const CACHE_DAYS = 30;

export function supabaseStore(): ChatStore & GeocodeCache & Pick<FindVetsContext, 'search'> {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set');
  const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

  const check = <T>(result: { data: T; error: { message: string } | null }): T => {
    if (result.error) throw new Error(`Chat storage: ${result.error.message}`);
    return result.data;
  };
  const count = async (query: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    const { count, error } = await query;
    if (error) throw new Error(`Chat storage: ${error.message}`);
    return count ?? 0;
  };
  const userMessages = () => db.from('chat_messages').select('id', { count: 'exact' }).eq('role', 'user');

  return {
    async conversationExists(id) {
      return check(await db.from('chat_conversations').select('id').eq('id', id))!.length > 0;
    },
    async createConversation(lang, timezone) {
      const { provider, modelId } = modelSettings(process.env);
      const row = {
        lang,
        timezone,
        ai_provider: provider,
        ai_model: modelId,
        test_mode: process.env.TEST_MODE === 'true',
      };
      return check(await db.from('chat_conversations').insert(row).select('id').single())!.id as string;
    },
    async deleteConversation(id) {
      check(await db.from('chat_conversations').delete().eq('id', id));
    },
    async addMessage(conversationId, role, content, locationShared, usage) {
      const row = {
        conversation_id: conversationId,
        role,
        content,
        location_shared: locationShared,
        input_tokens: usage?.inputTokens ?? null,
        output_tokens: usage?.outputTokens ?? null,
      };
      return check(await db.from('chat_messages').insert(row).select('id').single())!.id as number;
    },
    async addToolCall(conversationId, name, args, result) {
      const row = { conversation_id: conversationId, role: 'tool', tool_name: name, tool_args: args, tool_result: result };
      check(await db.from('chat_messages').insert(row));
    },
    async deleteMessage(id) {
      check(await db.from('chat_messages').delete().eq('id', id));
    },
    countInConversation: (conversationId, upToId) =>
      count(userMessages().eq('conversation_id', conversationId).lte('id', upToId).limit(1)),
    countSince: (since, upToId) =>
      count(userMessages().gte('created_at', since.toISOString()).lte('id', upToId).limit(1)),

    async getPlace(key) {
      const since = new Date(Date.now() - CACHE_DAYS * 24 * 60 * 60 * 1000).toISOString();
      const [row] = check(await db.from('geocode_cache').select('*').eq('query_key', key).gte('created_at', since))!;
      if (!row) return undefined;
      return row.found ? { name: row.display_name, lat: row.latitude, lng: row.longitude } : null;
    },
    async savePlace(key, place) {
      const row = {
        query_key: key,
        display_name: place?.name ?? null,
        latitude: place ? round2(place.lat) : null,
        longitude: place ? round2(place.lng) : null,
        found: place !== null,
        created_at: new Date().toISOString(),
      };
      check(await db.from('geocode_cache').upsert(row));
    },

    async search(params) {
      return check(await db.rpc('search_vets', params));
    },
  };
}
