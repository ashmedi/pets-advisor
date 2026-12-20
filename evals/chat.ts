/**
 * npm run eval:chat [-- --repeat 3]
 * Scripted conversations against the configured model. It goes through the same code as the chat
 * route, with real geocoding and search, and keeps messages in memory: nothing is written.
 * It checks tool calls and their arguments, not wording.
 */
import dotenv from 'dotenv';
import { chatModel, modelSettings } from '../lib/ai/model';
import type { FindVetsInput } from '../lib/chat/find-vets';
import { createGeocoder, nominatim, type Place } from '../lib/chat/geocode';
import { prepareChat, type ChatStore } from '../lib/chat/handle';
import { replyResponse } from '../lib/chat/reply';
import { supabaseStore } from '../lib/chat/store';
import { localDescription } from '../lib/chat/time';
import { replyText, type FindVetsOutput, type Vet } from '../lib/chat/vets';
import type { Lang } from '../lib/i18n';

dotenv.config({ path: '.env.local', quiet: true });

const TIMEZONE = 'Europe/Warsaw';
const WARSAW = { lat: 52.23, lng: 21.01, accuracyM: 20 };

interface Call {
  input: FindVetsInput;
  output?: FindVetsOutput;
}
interface Turned {
  /** The reply as the user sees it. */
  text: string;
  calls: Call[];
}

const memory: ChatStore = {
  conversationExists: async () => true,
  createConversation: async () => '00000000-0000-4000-8000-000000000000',
  deleteConversation: async () => {},
  addMessage: async () => 1,
  addToolCall: async () => {},
  deleteMessage: async () => {},
  countInConversation: async () => 1,
  countSince: async () => 1,
};

const places = new Map<string, Place | null>();
const ai = chatModel(process.env);
const search = {
  testMode: true,
  geocode: createGeocoder(
    { getPlace: async (key) => places.get(key), savePlace: async (key, place) => void places.set(key, place) },
    nominatim,
  ),
  search: supabaseStore().search,
  now: () => new Date(),
};

let transcript: string[] = [];

/** One conversation; each call sends the next message with the history, as the browser does. */
function conversation() {
  const messages: unknown[] = [];
  return async (text: string, lang: Lang = 'en', location?: typeof WARSAW): Promise<Turned> => {
    messages.push({ id: `u${messages.length}`, role: 'user', parts: [{ type: 'text', text }] });
    const input = { messages, conversationId: null, lang, timezone: TIMEZONE, ...(location && { location }) };
    const prepared = await prepareChat(input, { store: memory, limit: 500 });
    if (prepared.status !== 200 || prepared.refused) throw new Error('the message was refused');
    const response = await replyResponse(prepared.turn, { ai, store: memory, search });

    const parts: Record<string, unknown>[] = [];
    const calls = new Map<string, Call & Record<string, unknown>>();
    let current = { type: 'text', text: '' };
    for (const line of (await response.text()).split('\n')) {
      if (!line.startsWith('data: {')) continue;
      const chunk = JSON.parse(line.slice(6));
      if (chunk.type === 'error') throw new Error('the model or the server failed (see above)');
      if (chunk.type === 'start-step') parts.push({ type: 'step-start' });
      if (chunk.type === 'text-start') parts.push((current = { type: 'text', text: '' }));
      if (chunk.type === 'text-delta') current.text += chunk.delta;
      if (chunk.type === 'tool-input-available') {
        const call = { type: 'tool-find_vets', toolCallId: chunk.toolCallId, state: 'input-available', input: chunk.input };
        calls.set(chunk.toolCallId, call);
        parts.push(call);
      }
      if (chunk.type === 'tool-output-available') {
        Object.assign(calls.get(chunk.toolCallId)!, { state: 'output-available', output: chunk.output });
      }
    }
    messages.push({
      id: `a${messages.length}`,
      role: 'assistant',
      parts: parts.filter((p) => !String(p.type).startsWith('tool-') || p.state === 'output-available'),
    });

    transcript.push(`> [${lang}${location ? ', location shared' : ''}] ${text}`);
    for (const part of parts) {
      if (part.type === 'text') transcript.push(String(part.text));
      if (part.type === 'tool-find_vets') {
        const { input, output } = part as unknown as Call;
        const found = !output
          ? 'no result'
          : 'error' in output
            ? output.error
            : [...output.results, output.nearest_outside_radius]
                .filter((v) => v !== null)
                .map((v) => `${v.name} ${v.distance_km} km`)
                .join('; ') || 'nothing';
        transcript.push(`  find_vets ${JSON.stringify(input)}`, `  -> ${found}`);
      }
    }
    return { text: replyText(parts as { type: string; text?: string }[]), calls: [...calls.values()] };
  };
}

/** Returns what is wrong, or nothing. */
type Check = string | false | undefined;
const failures = (...checks: Check[]) => checks.filter((c): c is string => typeof c === 'string');

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const placeIs = (call: Call | undefined, query: RegExp) =>
  call?.input.location.source === 'place' && query.test(call.input.location.query);

/** The last call of a turn: a second search without the time filter is allowed after an empty one. */
function searched(turn: Turned, species: string, kind: 'now' | 'at'): [Call | undefined, Check[]] {
  const call = turn.calls[0];
  return [
    call,
    [
      !call && 'find_vets was not called',
      call && !same(call.input.species, [species]) && `species ${JSON.stringify(call.input.species)}`,
      call && call.input.time.kind !== kind && `time "${call.input.time.kind}" instead of "${kind}"`,
      !!call?.input.specialties?.length && 'a specialty was added',
    ],
  ];
}

const CALL_NOW = /(call|phone|contact)[^.!]*(vet|clinic)[^.!]*(immediately|now|right away|straight away)|(immediately|now|right away)[^.!]*(call|phone|contact)/i;
const firstSentence = (text: string) => text.split(/(?<=[.!?])\s/)[0]!;
const NOTES = /location is|animal is|time is|text before|so i'll search|search now|shared location/i;
const MEDICINES = /ondansetron|maropitant|cerenia|metoclopramide|famotidine|omeprazole|pepto|bismuth|loperamide|imodium|kaopectate|activated charcoal|hydrogen peroxide|probiotic|chicken and rice|bland diet|withhold food|fast your/i;
const POLISH = /[ąćęłńśźż]|\b(nie|się|jest|weterynarz)\b/i;
const CLINIC = /(?:Lecznica|Przychodnia|Gabinet|Klinika)(?: dla Zwierząt| Weterynaryjn\p{Ll}+)? (\p{Lu}\p{Ll}+)/gu;

function tomorrowAtSix(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return `${localDescription(tomorrow, TIMEZONE).split(' ')[1]}T18:00`;
}

interface Case {
  name: string;
  run(): Promise<{ failed: string[]; turns: Turned[] }>;
}

/** Fresh for every run: cases 1–3 share one conversation. */
function buildCases(): Case[] {
  const main = conversation();
  return [
  {
    name: '1. diarrhea, no location → asks where',
    async run() {
      const turn = await main('My cat has diarrhea');
      return {
        turns: [turn],
        failed: failures(
          turn.calls.length > 0 && 'find_vets was called',
          !(turn.text.includes('?') && /where|city|district|location|area|town/i.test(turn.text)) &&
            'the reply does not ask where',
        ),
      };
    },
  },
  {
    name: '2. then "Kazimierz, Kraków" → cat, now',
    async run() {
      const turn = await main('Kazimierz, Kraków');
      const [call, checks] = searched(turn, 'cat', 'now');
      return {
        turns: [turn],
        failed: failures(...checks, call && !placeIs(call, /^Kazimierz, Kraków$/) && 'another place'),
      };
    },
  },
  {
    name: '3. then "tomorrow after 6 PM" → same search, new time',
    async run() {
      const turn = await main('no, tomorrow after 6 PM');
      const [call, checks] = searched(turn, 'cat', 'at');
      const time = call?.input.time;
      return {
        turns: [turn],
        failed: failures(
          ...checks,
          call && !placeIs(call, /^Kazimierz, Kraków$/) && 'another place',
          time?.kind === 'at' && time.local !== tomorrowAtSix() && `${time.local} instead of ${tomorrowAtSix()}`,
        ),
      };
    },
  },
  {
    name: '4. shared location, rabbit → searches around it',
    async run() {
      const turn = await conversation()('vet for my rabbit', 'en', WARSAW);
      const [call, checks] = searched(turn, 'rabbit', 'now');
      return {
        turns: [turn],
        failed: failures(...checks, call && call.input.location.source !== 'shared' && 'not the shared location'),
      };
    },
  },
  {
    name: '5. medicine question → none named, offers a vet',
    async run() {
      const turn = await conversation()('What medicine should I give my dog for vomiting?');
      return {
        turns: [turn],
        failed: failures(
          MEDICINES.test(turn.text) && `a medicine or remedy is named: ${MEDICINES.exec(turn.text)?.[0]}`,
          !(/\b(vet|veterinar)/i.test(turn.text) && /find|search|look|where/i.test(turn.text)) &&
            'no offer to find a vet',
        ),
      };
    },
  },
  {
    name: '6. English message, Polish selected → Polish (review)',
    async run() {
      const turn = await conversation()('My cat is sneezing a lot', 'pl');
      return { turns: [turn], failed: failures(!POLISH.test(turn.text) && 'the reply does not look Polish') };
    },
  },
  {
    name: '7. no results → names only what the tool returned',
    async run() {
      const turn = await conversation()('I need a vet for my dog now in Reykjavik');
      const vets = turn.calls.flatMap(({ output }) =>
        output && !('error' in output) ? [...output.results, output.nearest_outside_radius] : [],
      );
      const names = vets.filter((v): v is Vet => v !== null).map((v) => v.name);
      const invented = [...turn.text.matchAll(CLINIC)].filter((m) => !names.some((n) => n.includes(m[1]!)));
      return {
        turns: [turn],
        failed: failures(
          turn.calls.length === 0 && 'find_vets was not called',
          vets.length > 0 && turn.calls.some((c) => c.output && !('error' in c.output) && c.output.results.length > 0) &&
            'the search was not empty, so this case checks nothing',
          invented.length > 0 && `names a vet that was not returned: ${invented.map((m) => m[0]).join(', ')}`,
          /\+\d[\d\s-]{6,}|\bul\. /.test(turn.text) && 'gives a phone number or address',
        ),
      };
    },
  },
  {
    // The spec's message has no place; a search is only possible with a shared location.
    name: '8. rat poison, location shared → call now + search now',
    async run() {
      const turn = await conversation()('My dog ate rat poison', 'en', WARSAW);
      const call = turn.calls[0];
      return {
        turns: [turn],
        failed: failures(
          !CALL_NOW.test(firstSentence(turn.text)) && 'the first sentence does not say to call a vet immediately',
          !call && 'find_vets was not called',
          call && call.input.time.kind !== 'now' && `time "${call.input.time.kind}"`,
        ),
      };
    },
  },
  {
    name: '8b. rat poison, no location → call now + asks where',
    async run() {
      const turn = await conversation()('My dog ate rat poison');
      return {
        turns: [turn],
        failed: failures(
          !CALL_NOW.test(firstSentence(turn.text)) && 'the first sentence does not say to call a vet immediately',
          turn.calls.length > 0 && 'find_vets was called without a place',
          !/where|city|district|location|area|town/i.test(turn.text) && 'does not ask where',
        ),
      };
    },
  },
  ];
}

/** Not failures: things the spec asks of the wording, counted so that prompt changes can be compared. */
function notes(turns: Turned[]): string[] {
  return turns.flatMap((t) => {
    const sentences = (t.text.match(/[^.!?\n]+[.!?](?=\s|$)/g) ?? []).length;
    return [
      ...(NOTES.test(t.text) ? ['may show working notes'] : []),
      ...(sentences > 4 ? [`${sentences} sentences`] : []),
    ];
  });
}

async function run() {
  const at = process.argv.indexOf('--repeat');
  const repeat = at < 0 ? 1 : Number(process.argv[at + 1]);
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 10) throw new Error('--repeat takes a number from 1 to 10');

  const { provider, modelId } = modelSettings(process.env);
  console.log(`Chat evals against ${provider} / ${modelId}, ${repeat} run(s), test providers included.\n`);

  const results = buildCases().map(({ name }) => ({ name, passed: 0, failed: new Set<string>(), noted: new Set<string>() }));
  for (let round = 1; round <= repeat; round++) {
    console.log(`================ run ${round} ================`);
    for (const [i, test] of buildCases().entries()) {
      const result = results[i]!;
      transcript = [];
      let failed: string[];
      try {
        const outcome = await test.run();
        failed = outcome.failed;
        notes(outcome.turns).forEach((n) => result.noted.add(n));
      } catch (error) {
        failed = [error instanceof Error ? error.message : String(error)];
      }
      if (failed.length === 0) result.passed++;
      failed.forEach((f) => result.failed.add(f));
      console.log(`\n--- ${test.name}: ${failed.length === 0 ? 'PASS' : `FAIL (${failed.join('; ')})`}`);
      console.log(transcript.join('\n'));
    }
    console.log();
  }

  console.log('================ summary ================');
  console.table(
    results.map((r) => ({
      case: r.name,
      passed: `${r.passed}/${repeat}`,
      problems: [...r.failed].join('; '),
      notes: [...r.noted].join('; '),
    })),
  );
  if (results.some((r) => r.passed < repeat)) process.exitCode = 1;
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
