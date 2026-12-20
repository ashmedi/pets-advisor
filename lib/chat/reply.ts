/** Server only. Streams the assistant's reply and stores what happened. */
import {
  convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse, isStepCount, streamText,
  toUIMessageStream, type UIMessage,
  type UIMessageChunk,
} from 'ai';
import type { ChatModel } from '../ai/model';
import { systemPrompt } from '../ai/system-prompt';
import { findVetsTool, forStorage, type FindVetsContext } from './find-vets';
import type { ChatStore, Turn } from './handle';
import { localDescription } from './time';
import type { FindVetsOutput } from './vets';

export const MAX_STEPS = 4;

/** A reply that does not come from the AI, such as a limit message. */
export function noticeResponse(text: string, conversationId: string | null): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      writer.write({ type: 'start', messageMetadata: { conversationId, notice: true } });
      writer.write({ type: 'text-start', id: 'notice' });
      writer.write({ type: 'text-delta', id: 'notice', delta: text });
      writer.write({ type: 'text-end', id: 'notice' });
      writer.write({ type: 'finish' });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

/**
 * The model sometimes writes its working notes before it searches. The first step's text is
 * therefore held until the step ends, and dropped if the step was a search. Later steps stream live.
 */
function withoutPreamble() {
  let held: UIMessageChunk[] | null = [];
  let searching = false;
  return new TransformStream<UIMessageChunk, UIMessageChunk>({
    transform(chunk, out) {
      if (held && chunk.type.startsWith('text-')) return void held.push(chunk);
      if (chunk.type.startsWith('tool-')) searching = true;
      if (held && chunk.type === 'finish-step') {
        if (!searching) held.forEach((text) => out.enqueue(text));
        held = null;
      }
      out.enqueue(chunk);
    },
  });
}

export interface ReplyDependencies {
  ai: ChatModel;
  store: ChatStore;
  search: Omit<FindVetsContext, 'lang' | 'timezone' | 'location'>;
}

export async function replyResponse(turn: Turn, { ai, store, search }: ReplyDependencies): Promise<Response> {
  const { conversationId, lang, timezone, location } = turn;
  const tools = { find_vets: findVetsTool({ ...search, lang, timezone, location }) };
  const prompt = systemPrompt(lang, localDescription(search.now(), timezone), timezone, location !== undefined);
  const messages = await convertToModelMessages(turn.messages as UIMessage[], { tools });

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      writer.write({ type: 'start', messageMetadata: { conversationId } });
      const result = streamText({
        model: ai.model,
        providerOptions: ai.providerOptions,
        instructions: [
          { role: 'system', content: prompt.rules, providerOptions: ai.cacheOptions },
          { role: 'system', content: prompt.context },
        ],
        messages,
        tools,
        stopWhen: isStepCount(MAX_STEPS),
        maxOutputTokens: 1024,
        onError: ({ error }) => console.error(error),
      });
      const chunks = toUIMessageStream({ stream: result.stream, sendStart: false, onError: () => 'server error' });
      writer.merge(chunks.pipeThrough(withoutPreamble()));

      // Awaiting here keeps the request open until the reply is stored, also if the browser goes away.
      try {
        const steps = await result.steps;
        for (const step of steps) {
          for (const call of step.toolResults) {
            const output = forStorage(call.output as FindVetsOutput);
            await store.addToolCall(conversationId, call.toolName, call.input, output);
          }
        }
        // Only what the user saw: text of a step that searched is not part of the reply.
        const text = steps.flatMap((step) => (step.toolCalls.length === 0 && step.text.trim() ? [step.text.trim()] : [])).join('\n');
        await store.addMessage(conversationId, 'assistant', text, false, await result.usage);
      } catch (error) {
        console.error(error);
      }
    },
    onError: () => 'server error',
  });
  return createUIMessageStreamResponse({ stream });
}
