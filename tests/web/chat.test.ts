import { describe, expect, it } from 'vitest';
import { dailyLimit, MAX_USER_MESSAGES, prepareChat, type ChatStore } from '../../lib/chat/handle';

function memoryStore() {
  const conversations = new Set<string>();
  const messages: { id: number; conversationId: string; role: string; at: Date }[] = [];
  let nextId = 1;
  let clock = new Date('2026-12-20T10:00:00Z');
  const users = () => messages.filter((m) => m.role === 'user');
  const store: ChatStore = {
    conversationExists: async (id) => conversations.has(id),
    createConversation: async () => {
      const id = `00000000-0000-4000-8000-${String(conversations.size + 1).padStart(12, '0')}`;
      conversations.add(id);
      return id;
    },
    deleteConversation: async (id) => void conversations.delete(id),
    addMessage: async (conversationId, role) => {
      messages.push({ id: nextId, conversationId, role, at: clock });
      return nextId++;
    },
    addToolCall: async () => {},
    deleteMessage: async (id) => void messages.splice(messages.findIndex((m) => m.id === id), 1),
    countInConversation: async (c, upTo) => users().filter((m) => m.conversationId === c && m.id <= upTo).length,
    countSince: async (since, upTo) => users().filter((m) => m.at >= since && m.id <= upTo).length,
  };
  return { store, conversations, messages, setClock: (d: string) => (clock = new Date(d)) };
}

const request = (text = 'hello', conversationId: string | null = null, extra: object = {}) => ({
  messages: [{ id: 'm', role: 'user', parts: [{ type: 'text', text }] }],
  conversationId,
  lang: 'en',
  timezone: 'Europe/Warsaw',
  ...extra,
});

/** Accepts or refuses one message; an accepted one gets a reply stored, as the route does. */
async function send(store: ChatStore, input: unknown, limit = 500, now = '2026-12-20T10:00:00Z') {
  const result = await prepareChat(input, { store, limit, now: new Date(now) });
  if (result.status !== 200) throw new Error(`status ${result.status}`);
  if (result.refused) return { limit: result.refused, conversationId: result.conversationId };
  await store.addMessage(result.turn.conversationId, 'assistant', 'reply', false);
  return { limit: undefined, conversationId: result.turn.conversationId };
}

describe('chat request', () => {
  it('creates a conversation once and stores both messages', async () => {
    const { store, conversations, messages } = memoryStore();
    const first = await send(store, request());
    const second = await send(store, request('again', first.conversationId));
    expect(second.conversationId).toBe(first.conversationId);
    expect(conversations.size).toBe(1);
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
  });

  it('starts a new conversation when the old one is gone', async () => {
    const { store } = memoryStore();
    const gone = '11111111-1111-4111-8111-111111111111';
    expect((await send(store, request('hi', gone))).conversationId).not.toBe(gone);
  });

  it.each([
    { timezone: 'Europe/Krakow' },
    { lang: 'de' },
    { conversationId: 'abc' },
    { messages: [] },
    { messages: [{ id: 'm', role: 'assistant', parts: [{ type: 'text', text: 'hi' }] }] },
    { location: { lat: 91, lng: 0, accuracyM: 1 } },
  ])('rejects %o', async (override) => {
    const { store, messages } = memoryStore();
    const result = await prepareChat({ ...request(), ...override }, { store, limit: 5 });
    expect(result.status).toBe(400);
    expect(messages).toHaveLength(0);
  });
});

describe('limits', () => {
  it('refuses more than 1000 characters without storing anything', async () => {
    const { store, messages, conversations } = memoryStore();
    expect((await send(store, request('a'.repeat(1001)))).limit).toBe('too_long');
    expect(messages.length + conversations.size).toBe(0);
    expect((await send(store, request('a'.repeat(1000)))).limit).toBeUndefined();
  });

  it(`allows ${MAX_USER_MESSAGES} user messages per conversation`, async () => {
    const { store } = memoryStore();
    let id: string | null = null;
    for (let i = 0; i < MAX_USER_MESSAGES; i++) {
      const reply = await send(store, request('hi', id));
      expect(reply.limit).toBeUndefined();
      id = reply.conversationId;
    }
    expect((await send(store, request('hi', id))).limit).toBe('conversation');
  });

  it('applies the daily limit to all users and leaves nothing behind', async () => {
    const { store, conversations, messages } = memoryStore();
    await send(store, request(), 1);
    const refused = await send(store, request(), 1);
    expect(refused).toMatchObject({ limit: 'daily', conversationId: null });
    expect(conversations.size).toBe(1);
    expect(messages).toHaveLength(2);
  });

  it('starts again at midnight UTC', async () => {
    const { store, setClock } = memoryStore();
    await send(store, request(), 1, '2026-12-20T23:59:00Z');
    setClock('2026-12-21T00:01:00Z');
    expect((await send(store, request(), 1, '2026-12-21T00:01:00Z')).limit).toBeUndefined();
  });

  it('reports the selected language with a refusal', async () => {
    const { store } = memoryStore();
    const result = await prepareChat(request('hi', null, { lang: 'pl' }), { store, limit: 0 });
    expect(result).toMatchObject({ refused: 'daily', lang: 'pl' });
  });

  it('reads DAILY_MESSAGE_LIMIT', () => {
    expect(dailyLimit(undefined)).toBe(500);
    expect(dailyLimit('1')).toBe(1);
    expect(() => dailyLimit('many')).toThrow();
  });
});
