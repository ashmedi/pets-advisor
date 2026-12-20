'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import Image from 'next/image';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { replyText, type FindVetsOutput } from '../lib/chat/vets';
import { Disclaimer } from './Disclaimer';
import { useLanguage } from './LanguageProvider';
import { LanguageSwitcher } from './LanguageSwitcher';
import { VetCards } from './VetCards';

const MAX_LENGTH = 1000;
const MAX_HISTORY = 60;

type Message = UIMessage<{ conversationId?: string | null; notice?: boolean }>;
type Location = { lat: number; lng: number; accuracyM: number };

/** What goes back to the server: no notices, and only completed searches. */
function history(messages: Message[]) {
  const kept = messages
    .filter((m) => !m.metadata?.notice)
    .map(({ id, role, parts }) => ({
      id,
      role,
      parts: parts.filter(
        (p) => p.type === 'text' || p.type === 'step-start' || ('state' in p && p.type === 'tool-find_vets' && p.state === 'output-available'),
      ),
    }))
    .filter((m) => m.parts.some((p) => p.type !== 'step-start'))
    .slice(-MAX_HISTORY);
  while (kept[0]?.role === 'assistant') kept.shift();
  return kept;
}

const transport = new DefaultChatTransport<Message>({
  api: '/api/chat',
  prepareSendMessagesRequest: ({ messages, body }) => ({ body: { ...body, messages: history(messages) } }),
  fetch: async (input, init) => {
    const response = await fetch(input, init);
    if (response.status === 401) window.location.assign('/login');
    return response;
  },
});

const textOf = (message: Message) => replyText(message.parts);

/** The last search of the reply that found something. */
function cardsOf(message: Message): FindVetsOutput | undefined {
  const outputs = message.parts.flatMap((p) =>
    p.type === 'tool-find_vets' && 'output' in p && p.output ? [p.output as FindVetsOutput] : [],
  );
  return outputs.findLast((o) => !('error' in o) && (o.results.length > 0 || o.nearest_outside_radius !== null));
}

export function Chat({ testMode }: { testMode: boolean }) {
  const { lang, t } = useLanguage();
  const { messages, sendMessage, regenerate, status, error } = useChat<Message>({ transport });
  const [draft, setDraft] = useState('');
  const [location, setLocation] = useState<Location | null>(null);
  const [locationFailed, setLocationFailed] = useState(false);
  const conversationId = useRef<string | null>(null);

  const busy = status === 'submitted' || status === 'streaming';
  const last = messages.at(-1);
  const answered = last?.role === 'assistant' && (textOf(last) !== '' || cardsOf(last) !== undefined);
  const failed = !busy && (error !== undefined || (last?.role === 'assistant' && !answered));

  useEffect(() => {
    const id = messages.findLast((m) => m.metadata?.conversationId)?.metadata?.conversationId;
    if (id) conversationId.current = id;
    // To the very bottom: the input bar would cover anything scrolled only into the window.
    if (messages.length > 0) window.scrollTo(0, document.documentElement.scrollHeight);
  }, [messages, status]);

  const body = () => ({
    conversationId: conversationId.current,
    lang,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(location && { location }),
  });

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setDraft('');
    setLocationFailed(false);
    void sendMessage({ text: trimmed }, { body: body() });
  };

  const useMyLocation = () => {
    setLocationFailed(false);
    if (!navigator.geolocation) return setLocationFailed(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocationFailed(false);
        setLocation({ lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy });
      },
      () => setLocationFailed(true),
      { timeout: 10_000 },
    );
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(draft);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-[720px] flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
        <div className="flex items-center gap-3">
          <Image src="/logo.png" alt="PetsAdvisor" width={2168} height={725} sizes="160px" priority className="h-12 w-auto" />
          {testMode && (
            <span className="rounded-full border border-brand px-2 py-0.5 text-xs whitespace-nowrap text-brand">
              {t.testData}
            </span>
          )}
        </div>
        <LanguageSwitcher />
      </header>
      <Disclaimer />

      <main className="flex-1 px-4 py-6">
        {messages.length === 0 ? (
          <div className="pt-8 text-center">
            <h1 className="text-2xl font-semibold">{t.empty.heading}</h1>
            <ul className="mt-6 flex flex-col items-center gap-3">
              {Object.entries(t.empty.examples).map(([key, example]) => (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => send(example)}
                    className="min-h-11 rounded-xl border border-line px-4 py-2 hover:bg-brand-tint"
                  >
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol aria-live="polite" className="flex flex-col gap-4">
            {messages.map((message) => {
              const text = textOf(message);
              const cards = cardsOf(message);
              if (message.role === 'user') {
                return (
                  <li key={message.id} className="max-w-[85%] self-end rounded-2xl bg-brand px-4 py-2 break-words whitespace-pre-wrap text-white">
                    {text}
                  </li>
                );
              }
              return (
                <li key={message.id} className="flex flex-col gap-3 break-words">
                  {text && <p className="whitespace-pre-wrap">{text}</p>}
                  {cards && <VetCards output={cards} />}
                </li>
              );
            })}
          </ol>
        )}
        {failed && (
          <div role="alert" className="mt-4 flex flex-wrap items-center gap-3">
            <p>{t.chat.error}</p>
            <button type="button" onClick={() => void regenerate({ body: body() })} className="min-h-11 rounded-xl border border-brand px-4 text-brand hover:bg-brand-tint">
              {t.chat.retry}
            </button>
          </div>
        )}
        {busy && !(last?.role === 'assistant' && textOf(last)) && (
          <div role="status" aria-label={t.chat.typing} className="mt-4 flex gap-1">
            {[0, 150, 300].map((delay) => (
              <span key={delay} className="size-2 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${delay}ms` }} />
            ))}
          </div>
        )}
      </main>

      <div className="sticky bottom-0 border-t border-line bg-surface-alt px-4 py-3">
        {locationFailed && <p role="status" className="mb-2 text-sm text-muted">{t.chat.locationError}</p>}
        {location && (
          <p className="mb-2 inline-flex items-center gap-1 rounded-full bg-brand-tint pl-3 text-sm">
            <span aria-hidden="true">📍</span>
            {t.chat.locationShared}
            <button type="button" onClick={() => setLocation(null)} aria-label={t.chat.removeLocation} className="size-11 rounded-full text-brand">
              ×
            </button>
          </p>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send(draft);
          }}
          className="flex items-end gap-2"
        >
          <button
            type="button"
            aria-label={t.chat.useLocation}
            title={t.chat.useLocation}
            onClick={useMyLocation}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-brand hover:bg-brand-tint"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.900-7 11-7 11Z" />
              <circle cx="12" cy="10" r="2.500" />
            </svg>
          </button>
          <textarea
            aria-label={t.chat.inputLabel}
            placeholder={t.chat.placeholder}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            maxLength={MAX_LENGTH}
            rows={1}
            className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-line bg-surface px-3 py-2"
          />
          <button
            type="submit"
            disabled={!draft.trim() || busy}
            className="min-h-11 shrink-0 rounded-xl bg-brand px-4 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {t.chat.send}
          </button>
        </form>
      </div>
    </div>
  );
}
