# Pets Advisor

Provider data in Supabase, loaded from the team's spreadsheet by a manually triggered import.
Specification: [docs/specs/iteration-1-data-import.md](docs/specs/iteration-1-data-import.md).

All commands below are for Windows PowerShell.

## Setup

### 1. Supabase project (once per team)

1. In the Supabase dashboard, create a project named `pets-advisor` in region **Frankfurt (eu-central-1)**. Save the database password in a password manager.
2. Under *Project Settings → API Keys*, note the **Project URL** and the **secret key** (`sb_secret_…`), or the legacy `service_role` key if the project shows only legacy keys.
3. Note the **project ref**: the `xxxx` part of `https://xxxx.supabase.co`.

The secret key bypasses all security rules. Never put it in code, the browser or git.

### 2. Local setup

Node.js 20 or newer is required (check with `node -v`).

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

## Development

```powershell
npm test            # offline
npm run test:db     # against the Supabase project; uses fixture ids 999001-999099
npm run typecheck
```
