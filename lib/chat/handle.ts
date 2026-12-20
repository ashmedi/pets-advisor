/** Validation, limits and storage of the user's message, before the AI is called. */
import { z } from 'zod';
import type { Lang } from '../i18n';
import { isTimeZone } from '../timezone';
import { findVetsInput } from './find-vets';
import { findVetsOutput } from './vets';

export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_USER_MESSAGES = 30;
export const MAX_HISTORY = 60;

const text = z.object({ type: z.literal('text'), text: z.string().max(8000) });
const part = z.union([
  text,
  z.object({ type: z.literal('step-start') }),
  // Earlier searches, so that the model knows what it has already found.
  z.object({
    type: z.literal('tool-find_vets'),
    toolCallId: z.string().max(200),
    state: z.literal('output-available'),
    input: findVetsInput,
    output: findVetsOutput,
  }),
]);

const message = z.discriminatedUnion('role', [
  z.object({ id: z.string().max(200), role: z.literal('user'), parts: z.array(text).min(1).max(4) }),
  z.object({ id: z.string().max(200), role: z.literal('assistant'), parts: z.array(part).max(40) }),
]);

const textOf = (parts: object[]) => parts.map((p) => ('text' in p ? p.text : '')).join('').trim();

const body = z.object({
  messages: z
    .array(message)
    .min(1)
    .max(MAX_HISTORY)
    .refine((all) => {
      const last = all.at(-1);
      return last?.role === 'user' && textOf(last.parts) !== '';
    }, 'the last message must be from the user'),
  conversationId: z.uuid().nullable(),
  lang: z.enum(['pl', 'en']),
  timezone: z.string().max(64).refine(isTimeZone, 'unknown time zone'),
  location: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracyM: z.number().min(0) })
    .optional(),
});

export type ChatRequest = z.infer<typeof body>;

export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface ChatStore {
  conversationExists(id: string): Promise<boolean>;
  createConversation(lang: Lang, timezone: string): Promise<string>;
  deleteConversation(id: string): Promise<void>;
  addMessage(
    conversationId: string,
    role: 'user' | 'assistant',
    content: string,
    locationShared: boolean,
    usage?: Usage,
  ): Promise<number>;
  addToolCall(conversationId: string, name: string, args: unknown, result: unknown): Promise<void>;
  deleteMessage(id: number): Promise<void>;
  /** User messages of one conversation up to and including a message id. */
  countInConversation(conversationId: string, upToId: number): Promise<number>;
  /** User messages of all conversations since a moment, up to and including a message id. */
  countSince(since: Date, upToId: number): Promise<number>;
}

export type Limit = 'too_long' | 'conversation' | 'daily';

/** An accepted message, ready for the AI. */
export type Turn = Omit<ChatRequest, 'conversationId'> & { conversationId: string };

export type Prepared =
  | { status: 400 }
  | { status: 200; refused: Limit; lang: Lang; conversationId: string | null }
  | { status: 200; refused?: undefined; turn: Turn };

export function dailyLimit(text: string | undefined): number {
  if (text === undefined || text.trim() === '') return 500;
  const limit = Number(text);
  if (!Number.isInteger(limit) || limit < 0) throw new Error('DAILY_MESSAGE_LIMIT must be a whole number');
  return limit;
}

export const startOfUtcDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

export async function prepareChat(
  input: unknown,
  { store, limit, now = new Date() }: { store: ChatStore; limit: number; now?: Date },
): Promise<Prepared> {
  const parsed = body.safeParse(input);
  if (!parsed.success) return { status: 400 };
  const { messages, lang, timezone, location } = parsed.data;
  const said = textOf(messages.at(-1)!.parts);

  let conversationId = parsed.data.conversationId;
  const refuse = (refused: Limit) => ({ status: 200 as const, refused, lang, conversationId });

  if (said.length > MAX_MESSAGE_LENGTH) return refuse('too_long');

  // A stored conversation is deleted after 90 days; a page left open then starts a new one.
  const isNew = conversationId === null || !(await store.conversationExists(conversationId));
  if (isNew) conversationId = await store.createConversation(lang, timezone);
  const id = conversationId!;

  // Save first, then count up to this message, so that parallel requests cannot all slip under a limit.
  const messageId = await store.addMessage(id, 'user', said, location !== undefined);
  const reason: Limit | null =
    (await store.countInConversation(id, messageId)) > MAX_USER_MESSAGES
      ? 'conversation'
      : (await store.countSince(startOfUtcDay(now), messageId)) > limit
        ? 'daily'
        : null;
  if (reason) {
    await store.deleteMessage(messageId);
    if (isNew) {
      await store.deleteConversation(id);
      conversationId = null;
    }
    return refuse(reason);
  }

  return { status: 200, turn: { messages, lang, timezone, location, conversationId: id } };
}
