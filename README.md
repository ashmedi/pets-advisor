# Pets Advisor

A chat that helps pet owners find a vet, on provider data in Supabase that is loaded from the team's spreadsheet by a manually triggered import.
Specifications are in [docs/specs/](docs/specs/).

All commands below are for Windows PowerShell.

## Setup

### 1. Supabase project (once per team)

1. In the Supabase dashboard, create a project named `pets-advisor` in region **Frankfurt (eu-central-1)**. Save the database password in a password manager.
2. Under *Project Settings → API Keys*, note the **Project URL** and the **secret key** (`sb_secret_…`), or the legacy `service_role` key if the project shows only legacy keys.
3. Note the **project ref**: the `xxxx` part of `https://xxxx.supabase.co`.

The secret key bypasses all security rules. Never put it in code, the browser or git.

### 2. Local setup

Node.js 20.9 or newer is required (check with `node -v`).

```powershell
npm install
Copy-Item .env.example .env.local
```

Fill in the real values in `.env.local`:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SECRET_KEY` | Secret key |
| `NOMINATIM_EMAIL` | Contact email sent to the Nominatim geocoding service |

`.env.local`, `data/` and `reports/` are gitignored. Do not commit them.

## Database

```powershell
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

`link` asks for the database password.

## Importing data

```powershell
npm run import -- --file data/<file>.xlsx [--dry-run] [--no-geocode] [--force]
```

Full instructions, including how to read the report, are in [docs/instructions.md](docs/instructions.md).

## Test data

Made-up providers (ids from 900000, names starting with `[TEST] `) in the same database as real data:

```powershell
npm run generate:test-data -- --count 200 [--broken 13] [--overwrite]
npm run import -- --file data/test-providers.xlsx
npm run test-data:clean            # shows the count only
npm run test-data:clean -- --yes   # deletes test providers only
```

## Searching vets

```powershell
npm run search -- --near "Kazimierz, Kraków" --species cat --open-now
npm run search -- --lat 51.5074 --lng -0.1278 --open-at "2026-12-20T18:00" --tz Europe/London --include-test
npm run search -- --near "Kraków" --emergency --species dog
```

| Option | Meaning |
|---|---|
| `--lat`, `--lng` or `--near "<place>"` | Where to search from (one of the two is required) |
| `--open-at <date-time>` | Open at this moment. Give an offset (`+01:00`, `Z`) or add `--tz` |
| `--open-now` | Open right now |
| `--emergency` | Open now and 24h or accepting emergencies. Not with `--open-at`, `--open-now` or `--specialties` |
| `--species`, `--specialties`, `--languages` | Comma-separated. All species and specialties must match, any language |
| `--home-visits yes\|no` | Filter on home visits |
| `--limit`, `--max-radius-km` | Defaults 3 and 50 |
| `--include-test` | Include test providers |
| `--json` | Print the raw result |

## Search endpoint

A Supabase Edge Function, described in [docs/specs/iteration-2b-search-endpoint.md](docs/specs/iteration-2b-search-endpoint.md). Deploying and calling it: [docs/instructions.md](docs/instructions.md#7-search-endpoint).

## Chat

A Next.js app: [docs/specs/iteration-3-chat.md](docs/specs/iteration-3-chat.md).

```powershell
npm run dev        # http://localhost:3000
```

It also reads `.env.local`. Besides the variables above it needs:

| Variable | Value |
|---|---|
| `AI_PROVIDER` | `anthropic` (default), `google` or `openai` |
| `AI_MODEL` | Exact model id of that provider. Default for Anthropic: `claude-haiku-5-5` |
| `ANTHROPIC_API_KEY` | Key from the Claude Console (platform.claude.com), with API credits |
| `TEST_MODE` | `true`: the search includes test providers and the page shows "Test data" |
| `SITE_PASSWORD` | Shared password. Empty means no password, for local use only |
| `SITE_COOKIE_SECRET` | Random text of 32 or more characters, required with a password |
| `DAILY_MESSAGE_LIMIT` | Messages per day (UTC) for all users together. Default 500 |

Restart `npm run dev` after changing `.env.local`.

### Switching the AI provider

Change `AI_PROVIDER` and `AI_MODEL`, add the key of that provider, and restart. No code changes.

| `AI_PROVIDER` | Key | Where to create it |
|---|---|---|
| `anthropic` | `ANTHROPIC_API_KEY` | Claude Console |
| `google` | `GOOGLE_GENERATIVE_AI_API_KEY` | Google AI Studio |
| `openai` | `OPENAI_API_KEY` | OpenAI platform |

Take the exact model id from the provider's current documentation. Run `npm run eval:chat` after switching.

**Do not use Gemini's free tier for the Vercel version.** Google's terms require paid services for apps used by people in the EEA, the UK and Switzerland. The free tier is acceptable only for a developer's own local testing.

### Geocoding

Place names are looked up with Nominatim, cached for 30 days and limited to one request per second per server instance. This is acceptable under Nominatim's usage policy only at the scale of a few password-protected testers. **A public launch needs a paid geocoding provider.**

### Checking how the AI behaves

```powershell
npm run eval:chat                     # scripted conversations; a pass/fail table and transcripts
npm run eval:chat -- --repeat 3       # the same, several times, to catch occasional failures
npm run chats:export                  # stored conversations to reports/chats-<date>.jsonl
npm run chats:export -- --since 2026-12-01
```

`eval:chat` calls the real model, so it costs a little. It writes nothing to the database. Exported conversations contain whatever users typed: keep the file private and delete it after the review. The database deletes conversations after 90 days.

## Development

```powershell
npm test            # offline
npm run test:db     # against the Supabase project; uses fixture ids 999001-999099
npm run typecheck
```
