/** npm run chats:export: stored conversations as JSON lines, for reviewing how the AI behaves. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from '../import/env.js';
import { parseExportArgs } from './args.js';

interface Page<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/** All rows of a query. The API returns a limited number per request. */
async function all<T>(query: (from: number, to: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await query(rows.length, rows.length + 999);
    if (error) throw new Error(`Export failed: ${error.message}`);
    if (!data?.length) return rows;
    rows.push(...data);
  }
}

async function main() {
  const { since } = parseExportArgs(process.argv.slice(2));
  const env = loadEnv();
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

  const conversations = await all<{ id: string }>((from, to) => {
    let query = db.from('chat_conversations').select('*').order('created_at').order('id').range(from, to);
    if (since) query = query.gte('created_at', since);
    return query;
  });

  const lines: string[] = [];
  for (let i = 0; i < conversations.length; i += 100) {
    const batch = conversations.slice(i, i + 100);
    const messages = await all<{ conversation_id: string }>((from, to) =>
      db.from('chat_messages').select('*').in('conversation_id', batch.map((c) => c.id)).order('id').range(from, to),
    );
    const byConversation = new Map<string, typeof messages>();
    for (const m of messages) byConversation.set(m.conversation_id, [...(byConversation.get(m.conversation_id) ?? []), m]);
    for (const conversation of batch) {
      const own = (byConversation.get(conversation.id) ?? []).map(({ conversation_id, ...message }) => message);
      lines.push(JSON.stringify({ ...conversation, messages: own }));
    }
  }

  const file = `reports/chats-${new Date().toISOString().slice(0, 10)}.jsonl`;
  mkdirSync('reports', { recursive: true });
  writeFileSync(file, lines.map((line) => `${line}\n`).join(''));
  console.log(`${lines.length} conversation(s) written to ${file}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
