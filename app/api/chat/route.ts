// The password gate (proxy.ts) protects this route.
import { chatModel } from '../../../lib/ai/model';
import { createGeocoder, nominatim } from '../../../lib/chat/geocode';
import { dailyLimit, prepareChat } from '../../../lib/chat/handle';
import { noticeResponse, replyResponse } from '../../../lib/chat/reply';
import { supabaseStore } from '../../../lib/chat/store';
import { MESSAGES } from '../../../lib/i18n';

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const ai = chatModel(process.env);
    const store = supabaseStore();
    const input: unknown = await request.json().catch(() => null);
    const prepared = await prepareChat(input, { store, limit: dailyLimit(process.env.DAILY_MESSAGE_LIMIT) });
    if (prepared.status === 400) return Response.json({ error: 'invalid request' }, { status: 400 });
    if (prepared.refused) {
      return noticeResponse(MESSAGES[prepared.lang].limits[prepared.refused], prepared.conversationId);
    }
    return await replyResponse(prepared.turn, {
      ai,
      store,
      search: {
        testMode: process.env.TEST_MODE === 'true',
        geocode: createGeocoder(store, nominatim),
        search: store.search,
        now: () => new Date(),
      },
    });
  } catch (error) {
    console.error(error);
    return Response.json({ error: 'server error' }, { status: 500 });
  }
}
