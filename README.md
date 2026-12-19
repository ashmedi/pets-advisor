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

## Development

```powershell
npm test
npm run typecheck
```
