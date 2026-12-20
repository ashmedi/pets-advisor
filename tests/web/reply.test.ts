import type { LanguageModelV4StreamPart } from '@ai-sdk/provider';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it, vi } from 'vitest';
import type { ChatStore, Turn } from '../../lib/chat/handle';
import { replyResponse } from '../../lib/chat/reply';

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};
const finish = (unified: 'stop' | 'tool-calls') => ({ type: 'finish' as const, finishReason: { unified, raw: undefined }, usage });

const vet = {
  id: 7, name: 'Vet', distance_km: 0.4, street_address: 'Street 1', postal_code: null, city: 'Kraków',
  latitude: 50.05, longitude: 19.94, phone: '+48 123', website: null, booking_url: null, species: ['cat'],
  specialties: [], is_24h: true, accepts_emergencies: true, is_open_at_requested_time: true,
  open_until_local: null, hours_on_requested_day: null,
};

describe('reply', () => {
  const turnOf = (): Turn => ({
    messages: [{ id: 'm', role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
    conversationId: 'c',
    lang: 'en',
    timezone: 'Europe/Warsaw',
  });

  it('shows the text of a reply that does not search', async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream<LanguageModelV4StreamPart>({
          chunks: [
            { type: 'text-start', id: 't' },
            { type: 'text-delta', id: 't', delta: 'Where are you?' },
            { type: 'text-end', id: 't' },
            finish('stop'),
          ],
        }),
      }),
    });
    const addMessage = vi.fn(async () => 1);
    const response = await replyResponse(turnOf(), {
      ai: { model, providerOptions: {}, cacheOptions: {} },
      store: { addMessage } as unknown as ChatStore,
      search: { testMode: true, geocode: async () => null, search: async () => null, now: () => new Date() },
    });
    expect(await response.text()).toContain('Where are you?');
    expect(addMessage).toHaveBeenCalledWith('c', 'assistant', 'Where are you?', false, expect.anything());
  });

  it('streams the cards and stores the search and the answer without contact details', async () => {
    const input = { location: { source: 'shared' }, time: { kind: 'now' } };
    const steps: LanguageModelV4StreamPart[][] = [
      [
        { type: 'text-start', id: 'p' },
        { type: 'text-delta', id: 'p', delta: 'Working notes.' },
        { type: 'text-end', id: 'p' },
        { type: 'tool-call' as const, toolCallId: 'c1', toolName: 'find_vets', input: JSON.stringify(input) }, finish('tool-calls'),
      ],
      [
        { type: 'text-start' as const, id: 't' },
        { type: 'text-delta' as const, id: 't', delta: 'Found one.' },
        { type: 'text-end' as const, id: 't' },
        finish('stop'),
      ],
    ];
    const model = new MockLanguageModelV4({
      doStream: async () => ({ stream: simulateReadableStream({ chunks: steps.shift()! }) }),
    });
    const addToolCall = vi.fn(async () => {});
    const addMessage = vi.fn(async () => 1);
    const turn: Turn = {
      messages: [{ id: 'm', role: 'user', parts: [{ type: 'text', text: 'cat vet' }] }],
      conversationId: 'c',
      lang: 'en',
      timezone: 'Europe/Warsaw',
      location: { lat: 50.061234, lng: 19.936789, accuracyM: 5 },
    };

    const response = await replyResponse(turn, {
      ai: { model, providerOptions: {}, cacheOptions: {} },
      store: { addToolCall, addMessage } as unknown as ChatStore,
      search: {
        testMode: true,
        geocode: async () => null,
        search: async () => ({ results: [vet], nearest_outside_radius: null }),
        now: () => new Date('2026-12-20T10:00:00Z'),
      },
    });
    const body = await response.text();

    expect(body).toContain('+48 123'); // the cards get the full result
    expect(body).toContain('Found one.');
    expect(body).not.toContain('Working notes');
    expect(addToolCall).toHaveBeenCalledWith('c', 'find_vets', input, {
      results: [{ id: 7, distance_km: 0.4 }],
      nearest_outside_radius: null,
    });
    expect(addMessage).toHaveBeenCalledWith('c', 'assistant', 'Found one.', false, expect.objectContaining({ inputTokens: 20 }));
    // the model never sees the phone number or the address
    expect(JSON.stringify(model.doStreamCalls[1]!.prompt)).not.toMatch(/\+48|Street 1/);
  });
});
