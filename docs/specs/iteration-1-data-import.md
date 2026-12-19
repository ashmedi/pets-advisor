# Pets Advisor – Iteration 1: provider data in Supabase

**Goal:** create the database for providers in Supabase and a repeatable, manually triggered import that loads the team's spreadsheet into it, geocodes addresses, and marks providers that disappeared from the sheet as inactive.

**Not in this iteration:** products, online services, any web app or chat, search functions, scheduled sync, admin UI. The schema must not block adding these later.

---

## 1. Rules for Claude Code

- Work through the steps in section 5 **in order**. Stop at every **CHECKPOINT**, summarise what was done, and wait for the user's confirmation before continuing.
- **Do not assume.** If anything in this spec is unclear, contradictory, or missing, stop and ask the user. Never invent data values, URLs, keys or names.
- The user works on **Windows with PowerShell**. Every command you give the user must work in PowerShell.
- Never commit secrets. `.env.local`, `data/` and `reports/` must be gitignored before the first commit.
- The user created the git repository `pets-advisor` themselves. Do not re-initialise it or change its remote.

## 2. Decisions already made

| Topic | Decision |
|---|---|
| Language / runtime | TypeScript on Node.js, package manager **npm** |
| Database | New Supabase cloud project, region **Frankfurt (eu-central-1)** |
| Schema changes | SQL migration files in the repo, pushed with the Supabase CLI (`db push`). No local Supabase, no Docker |
| Data source of truth | A shared Google Sheet maintained by the team |
| How the import gets the data | Someone downloads the Google Sheet as **.xlsx** and runs the import on that file |
| Trigger | Manual (`npm run import`) |
| Scope | Sheet `providers` only. `products` and `online_services` stay in the file but are ignored |
| Provider removed from the sheet | Marked **inactive**, never deleted. Reactivated if it reappears |
| Geocoding | **Nominatim** (OpenStreetMap), contact email from `.env.local` |
| Country format | ISO 3166-1 alpha-2 codes (`PL`, `US`) |
| Multi-select cells | Google Sheets multi-select dropdowns, exported as `cat, rabbit` |
| Invalid rows | Rows missing a required field are skipped and reported. Everything else imports, with warnings. An existing provider whose row is skipped keeps its data and active status |

## 3. Repository layout

```
pets-advisor/
├─ supabase/
│  ├─ config.jsonc             (created by `supabase init`)
│  ├─ .gitignore               (created by `supabase init`)
│  ├─ README.md                (created by `supabase init`)
│  └─ migrations/
│     ├─ <timestamp>_init_providers.sql
│     └─ <timestamp>_keep_skipped_providers.sql
├─ scripts/
│  └─ import/
│     ├─ index.ts              CLI entry point
│     ├─ read-workbook.ts      reads the .xlsx into plain rows
│     ├─ parse-provider.ts     validation + normalisation of one row
│     ├─ hours.ts              opening-hours parser
│     ├─ geocode.ts            Nominatim client with rate limit
│     ├─ apply.ts              writes to Supabase
│     └─ report.ts             builds and saves the report
├─ tests/                      vitest unit tests
├─ docs/
│  ├─ specs/iteration-1-data-import.md   (this file)
│  └─ data-refresh.md          procedure for the team (written in step 6)
├─ data/                       .xlsx files to import (gitignored)
├─ reports/                    import reports (gitignored)
├─ .env.example
├─ .env.local                  (gitignored)
├─ package.json
├─ tsconfig.json
└─ README.md
```

A Next.js app will be added at the repository root in a later iteration. Do not create it now.

## 4. Data contract: the `providers` sheet

The importer reads the sheet named exactly `providers`. Row 1 is the header. Reading stops at the first row where every cell is empty (the sheet has dropdowns down to row ~1000).

The header must contain exactly these columns (order does not matter):

`id, type, name, country, city, street_address, postal_code, region, latitude, longitude, timezone, phone, email, website, profile_url, booking_url, species, specialties, services, home_visits, service_area, languages, is_24h, accepts_emergencies, hours_mon, hours_tue, hours_wed, hours_thu, hours_fri, hours_sat, hours_sun, hours_notes, last_verified`

- A **missing** expected column means the import aborts before writing anything.
- An **extra** column produces a warning and is ignored.

### 4.1 Cell normalisation (all columns)

Cells can arrive as strings, numbers, dates, rich text or hyperlink objects. Convert each to plain text (hyperlink → its text, rich text → concatenated text), trim it, and treat an empty string as `null`.

### 4.2 Column rules

Two kinds of problem:

- **Error.** The row is skipped. Only required fields cause errors.
- **Warning.** The row is imported, but the invalid optional value is stored as `null` (or an empty list) and the problem appears in the report.

| Column | Required | Rule |
|---|---|---|
| `id` | yes | Positive integer (`1` and `1.0` are both 1). If the same id appears on more than one row, **all** rows with that id are errors |
| `type` | yes | One of: `vet, groomer, behaviorist, trainer, pet_sitter, pet_hotel, pet_cemetery` |
| `name` | yes | Non-empty text |
| `country` | yes | Two letters, stored uppercase, matching `^[A-Z]{2}$` |
| `city` | yes | Non-empty text |
| `timezone` | yes | Valid IANA zone. Check with `new Intl.DateTimeFormat('en', { timeZone })`, which throws on invalid zones |
| `street_address`, `postal_code`, `region`, `service_area`, `hours_notes` | no | Text. A numeric `postal_code` is converted to text |
| `latitude`, `longitude` | no | Both present or both empty. Latitude −90…90, longitude −180…180. Only one present, or out of range: warning, both `null` |
| `phone` | no | Strip spaces, `-`, `(`, `)`, `.`. Result must match `^\+[1-9]\d{6,14}$` (international format) |
| `email` | no | Basic `x@y.z` check |
| `website`, `profile_url`, `booking_url` | no | Must parse as a URL with `http:` or `https:`. This catches placeholders like `[link do profilu]` |
| `species` | no | Multi-select. Allowed: `dog, cat, rabbit, rodent, ferret, bird, reptile, fish, other_exotic` |
| `specialties` | no | Multi-select. Allowed: `general_practice, surgery, internal_medicine, dermatology, dentistry, cardiology, orthopedics, ophthalmology, oncology, neurology, diagnostic_imaging, exotic_animals` |
| `services` | no | Multi-select. Allowed: `grooming, training, behavior_consultation, dog_walking, home_visits, overnight_care, boarding, burial, cremation` |
| `languages` | no | Multi-select of ISO 639-1 codes, stored lowercase, each matching `^[a-z]{2}$` |
| `home_visits`, `is_24h`, `accepts_emergencies` | no | `yes` → `true`, `no` → `false` (case-insensitive), empty → `null` |
| `hours_mon` … `hours_sun` | no | See 4.3 |
| `last_verified` | no | Excel date or text `YYYY-MM-DD`, stored as a date |

**Multi-select parsing:**

1. Split on `,` or `;`, trim, lowercase, and remove duplicates.
2. Keep the allowed values.
3. Each unknown value produces a warning naming the value, and is dropped.

**Completeness warnings for vets.** For rows with `type = vet`, add a warning (not an error) when any of these is missing:

- `phone`, `street_address`, `species`, `is_24h` or `accepts_emergencies`
- all seven `hours_*` columns, unless `is_24h` is `true`

### 4.3 Opening hours

Each `hours_*` cell holds one day, in the provider's local time:

- `closed`: closed that day.
- Empty: unknown. Nothing is stored, and the vet completeness warning above applies.
- One or more ranges separated by commas, each `HH:MM-HH:MM`, for example `08:00-12:00,14:00-18:00`. Spaces around separators are allowed. Hours run 00–23 for opening times; `24:00` is allowed only as a closing time.
- `00:00-24:00`: open all day.
- **Overnight range** (closing earlier than opening, e.g. `20:00-02:00` on Monday): store it as two rows, Monday `20:00–24:00` and Tuesday `00:00–02:00`. Sunday wraps to Monday.
- Anything else: warning, and nothing is stored for that day.
- Ranges on the same day that overlap: warning, and nothing is stored for that day.

## 5. Steps

### Step 0 – done by the user before Claude Code starts

1. In the Supabase dashboard, create a new project named `pets-advisor` in region **Frankfurt (eu-central-1)**. Save the database password in a password manager.
2. Under *Project Settings → API Keys*, note:
   - the **Project URL**
   - the **secret key** (`sb_secret_…`), or the legacy `service_role` key if the project shows only legacy keys

   The secret key bypasses all security rules. Never put it in code, the browser or git.
3. Note the **project ref**: the `xxxx` part of `https://xxxx.supabase.co`.
4. Confirm in PowerShell that Node.js is version 20 or newer: `node -v`.

### Step 1 – scaffold the project

1. Create `package.json` (name `pets-advisor`, `"private": true`, `"type": "module"`), with scripts:
   - `"import": "tsx scripts/import/index.ts"`
   - `"test": "vitest run"`
   - `"typecheck": "tsc --noEmit"`
2. Install runtime dependencies: `@supabase/supabase-js`, `exceljs`, `zod`, `dotenv`.
3. Install dev dependencies: `typescript`, `tsx`, `vitest`, `@types/node`, `supabase` (the Supabase CLI, run with `npx supabase`).
4. Add `tsconfig.json` with `strict: true`, `module` and `moduleResolution` set to `NodeNext`, and `target: ES2022`.
5. Add `.gitignore` with: `node_modules/`, `.env.local`, `data/`, `reports/`, `supabase/.temp/`.
6. Add `.env.example`:
   ```
   SUPABASE_URL=https://your-project-ref.supabase.co
   SUPABASE_SECRET_KEY=your-secret-key
   NOMINATIM_EMAIL=your-contact-email
   ```
   Tell the user to run `Copy-Item .env.example .env.local` and fill in the real values. The importer loads `.env.local` explicitly with dotenv. If any variable is missing, it exits with a clear message.
7. Run `npx supabase init` (creates `supabase/`).
8. Write `README.md` with these setup steps.

**CHECKPOINT 1**

### Step 2 – database migration

1. Tell the user to run `npx supabase login`, then `npx supabase link --project-ref <project-ref>`. The link command asks for the database password from step 0.
2. Create the migration with `npx supabase migration new init_providers` and fill it with the SQL below.

```sql
-- PostGIS for distance search in later iterations
create extension if not exists postgis with schema extensions;

-- One row per import run
create table public.import_runs (
  id                     bigint generated always as identity primary key,
  source_file            text not null,
  started_at             timestamptz not null default now(),
  finished_at            timestamptz,
  status                 text not null default 'running'
                         check (status in ('running', 'succeeded', 'failed')),
  rows_read              integer,
  rows_imported          integer,
  rows_skipped           integer,
  providers_deactivated  integer,
  providers_reactivated  integer,
  report                 jsonb
);

create table public.providers (
  id                   integer primary key,          -- id from the sheet, never reused
  type                 text not null check (type in
                         ('vet','groomer','behaviorist','trainer','pet_sitter','pet_hotel','pet_cemetery')),
  name                 text not null,
  country              char(2) not null check (country ~ '^[A-Z]{2}$'),
  city                 text not null,
  street_address       text,
  postal_code          text,
  region               text,
  latitude             double precision check (latitude between -90 and 90),
  longitude            double precision check (longitude between -180 and 180),
  location             extensions.geography(Point, 4326)
                         generated always as (
                           case when latitude is not null and longitude is not null
                             then extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography
                           end
                         ) stored,
  location_source      text check (location_source in ('sheet', 'nominatim')),
  geocoded_address     text,                          -- address string last sent to Nominatim
  timezone             text not null,
  phone                text,
  email                text,
  website              text,
  profile_url          text,
  booking_url          text,
  species              text[] not null default '{}' check (species <@ array
                         ['dog','cat','rabbit','rodent','ferret','bird','reptile','fish','other_exotic']::text[]),
  specialties          text[] not null default '{}' check (specialties <@ array
                         ['general_practice','surgery','internal_medicine','dermatology','dentistry','cardiology',
                          'orthopedics','ophthalmology','oncology','neurology','diagnostic_imaging','exotic_animals']::text[]),
  services             text[] not null default '{}' check (services <@ array
                         ['grooming','training','behavior_consultation','dog_walking','home_visits',
                          'overnight_care','boarding','burial','cremation']::text[]),
  home_visits          boolean,
  service_area         text,
  languages            text[] not null default '{}',
  is_24h               boolean,
  accepts_emergencies  boolean,
  hours_notes          text,
  last_verified        date,
  is_active            boolean not null default true,
  first_imported_at    timestamptz not null default now(),
  last_seen_at         timestamptz not null default now(),
  deactivated_at       timestamptz,
  last_import_run_id   bigint references public.import_runs(id),
  updated_at           timestamptz not null default now()
);

create index providers_location_idx    on public.providers using gist (location);
create index providers_type_active_idx on public.providers (type, is_active);

-- Opening hours in the provider's local time. weekday: 1 = Monday … 7 = Sunday (ISO)
create table public.provider_opening_hours (
  id           bigint generated always as identity primary key,
  provider_id  integer not null references public.providers(id) on delete cascade,
  weekday      smallint not null check (weekday between 1 and 7),
  opens_at     time not null,
  closes_at    time not null,          -- '24:00' is allowed and means end of day
  check (closes_at > opens_at)
);

create index provider_opening_hours_lookup_idx on public.provider_opening_hours (provider_id, weekday);

-- No public access in this iteration. Only the secret key (service role) can read or write.
alter table public.import_runs            enable row level security;
alter table public.providers              enable row level security;
alter table public.provider_opening_hours enable row level security;

-- New Supabase projects no longer grant table access to API roles by default.
-- Only service_role gets access; anon and authenticated get none.
grant select, insert, update, delete
  on public.import_runs, public.providers, public.provider_opening_hours
  to service_role;
```

If Postgres rejects the generated `location` column, stop and tell the user. Propose replacing it with a trigger that sets `location` on insert and update, and wait for approval.

3. In the same migration, add the function `public.apply_provider_import(p_run_id bigint, p_rows jsonb) returns jsonb`, which applies a whole import **in one transaction**:
   - `p_rows` is a JSON array of already validated providers. Each provider has every `providers` column the importer sets, plus `hours`: an array of `{weekday, opens_at, closes_at}`.
   - For each provider:
     1. Upsert into `providers` by `id`, overwriting all sheet-derived columns.
     2. Set `is_active = true`, `deactivated_at = null`, `last_seen_at = now()`, `last_import_run_id = p_run_id`, `updated_at = now()`. Keep `first_imported_at` unchanged on update.
     3. Delete the provider's rows in `provider_opening_hours` and insert the new ones.
   - Then set `is_active = false` and `deactivated_at = now()` on every provider that is currently active and whose `id` is **not** in `p_rows` and not in `p_keep_ids` (`integer[]`, the ids of rows skipped because of errors; added by the second migration).
   - Return `{ "imported": n, "reactivated": n, "deactivated": n, "deactivated_ids": [...] }`. "Reactivated" counts providers that were inactive before this run.
   - Use `security definer` and `set search_path = public, extensions`. Then `revoke execute ... from public, anon, authenticated` and `grant execute ... to service_role`.
4. Tell the user to run `npx supabase db push`.

**CHECKPOINT 2.** The user confirms that the three tables appear in the Supabase dashboard (Table Editor).

### Step 3 – the importer

**Command:**

```
npm run import -- --file data/<file>.xlsx [--dry-run] [--no-geocode] [--force]
```

- `--dry-run`: read, validate and print the full report. Write nothing to the database and make no Nominatim calls; the report says how many addresses *would* be geocoded. The dry run still reads the current providers from Supabase, so the deactivation preview is accurate.
- `--no-geocode`: import without calling Nominatim. Existing coordinates are kept.
- `--force`: skip the safety check below.

**Flow:**

1. Load `.env.local`, then read the workbook (4.1) and parse every row (4.2, 4.3).
2. Load existing providers from Supabase: `id, is_active, latitude, longitude, location_source, geocoded_address`.
3. **Safety check.** Abort without writing if either is true:
   - zero rows are valid
   - the run would deactivate more than 50% of currently active providers, not counting those kept because their row has errors (skip this check when fewer than 10 providers are active)

   `--force` overrides the second check only.
4. Geocode (section 3.1).
5. Insert an `import_runs` row with status `running`. Call `apply_provider_import`. Update the run with counts, `finished_at`, the full report, and status `succeeded` or `failed`.
6. Print the report and save it as `reports/import-<YYYYMMDD-HHmmss>.json`.

#### 3.1 Geocoding rules

- If the sheet has coordinates: use them, set `location_source = 'sheet'` and `geocoded_address = null`. No call.
- If `street_address` is empty: no call, coordinates `null`, and a warning. A city-centre point would make "nearest vet" results misleading.
- Otherwise build the address key: `street_address | postal_code | city | region | country`, each part trimmed.
  - If the key equals the stored `geocoded_address`, reuse the stored coordinates. No call.
  - Otherwise call Nominatim structured search:
    ```
    GET https://nominatim.openstreetmap.org/search
        ?street=…&city=…&postalcode=…&state=…&countrycodes=<country lowercase>
        &format=jsonv2&limit=1&email=<NOMINATIM_EMAIL>
    ```
    Send the header `User-Agent: pets-advisor-import/0.1 (<NOMINATIM_EMAIL>)`. Leave out empty parameters.
    In the `street` parameter only, remove a leading `ul.` and a trailing suite or unit number (`Suite 450`, `Ste. 2B`, `Unit C`, `#12`), which Nominatim does not recognise. The stored address and the address key keep the text as typed.
- **Rate limit:** at most 1 request per second. Wait 1,100 ms between calls. Never run calls in parallel. These limits are required by Nominatim's usage policy.
- **Found:** store coordinates, `location_source = 'nominatim'`, and `geocoded_address = <key>`.
- **Not found:** coordinates `null`, `geocoded_address = <key>` (so the same failing address is not retried every run), and a warning asking the team to check the address or add coordinates.
- **Network or HTTP error:** coordinates unchanged, `geocoded_address` unchanged (so it is retried next run), and a warning.

#### 3.2 Report

```
Import report – data/<file>.xlsx – <timestamp> – DRY RUN | APPLIED
Rows read: 5 | imported: 5 | skipped: 0
Geocoded: 3 new, 0 reused, 0 not found, 2 without street address
Deactivated: 0 | Reactivated: 0

ERRORS (rows skipped)
  row 7, id 12: country "Poland" is not a 2-letter code

WARNINGS
  row 2, id 1 (Gabinet weterynaryjny): vet without phone
  ...
```

Row numbers are spreadsheet row numbers (header = row 1), so the team can find them. Group warnings by row.

**CHECKPOINT 3.** Show the user the dry-run report on their sample file before writing anything.

### Step 4 – tests

Write vitest unit tests for:

- **Hours:**
  - a single range
  - two ranges
  - `closed`, and empty
  - `00:00-24:00`
  - an overnight range, including Sunday wrapping to Monday
  - invalid formats
  - overlapping ranges
- **Multi-select:**
  - `cat, rabbit`, `cat;rabbit`, `Cat, cat`
  - an unknown value
- **yes/no:** `yes`, `No`, empty, and an invalid value
- **Phone normalisation:** valid and invalid numbers
- **URL validation:** including the placeholder `[link do profilu na vetloove]`
- **Required fields and ids:** a missing required field gives an error; duplicate ids give errors on all rows with that id
- **Address key:** building the geocoding address key
- **Street query:** cleaning the street sent to Nominatim

`npm test` and `npm run typecheck` must both pass.

### Step 5 – first real import

1. The user puts the downloaded sheet in `data/`.
2. Run a dry run, review the report with the user, then run the real import.
3. Run the import again on the same file. Expected: no Nominatim calls, nothing deactivated.

**CHECKPOINT 4.** Go through the acceptance checks in section 6 with the user.

### Step 6 – refresh procedure for the team

Write `docs/data-refresh.md` in plain language for non-developers:

1. Edit data **only in the shared Google Sheet**, not in Excel. Excel rejects multi-select cells.
2. Never change or reuse an `id`. A new provider gets the next unused number.
3. To remove a provider, delete its row. The app will mark it inactive; nothing is lost. Adding the row back with the same `id` reactivates it.
4. To import:
   1. In Google Sheets, choose *File → Download → Microsoft Excel (.xlsx)*.
   2. Save the file into `pets-advisor/data/`.
   3. Run `npm run import -- --file data/<file>.xlsx --dry-run` and read the report.
   4. Fix any errors in the Google Sheet, then download again.
   5. Run the same command without `--dry-run`.
5. How to read the report, and what each common warning means.

## 6. Acceptance checks

Run in the Supabase SQL editor where indicated.

- [ ] `npx supabase db push` applied the migration. Tables `providers`, `provider_opening_hours` and `import_runs` exist, with RLS enabled.
- [ ] `npm test` and `npm run typecheck` pass.
- [ ] Every sample row was either imported or reported as an error with a clear reason.
- [ ] Rows with a street address have coordinates. Check with:
  ```sql
  select id, name, city, latitude, longitude, location_source from providers order by id;
  ```
- [ ] A second import of the same file made zero Nominatim calls (shown in the report).
- [ ] Deactivation works:
  1. Delete one row from a copy of the file and import it. That provider has `is_active = false` and `deactivated_at` set; the others are unchanged.
  2. Import the original file again. The provider is active again and the report shows 1 reactivated.
- [ ] `select * from import_runs order by id desc;` shows one row per real import, with counts and the report.
- [ ] Public access is blocked: a `select` on `providers` with the publishable/anon key fails with "permission denied" (or returns no rows).
- [ ] `git status` shows no `.env.local`, `data/` or `reports/` files.

## 7. Later iterations (do not build now)

- Vet search function: distance, open at a given time in the provider's time zone, species and specialty filters.
- Read access for the web app (RLS policies or a server-side API).
- Importing `products` and `online_services`.
- Reading the Google Sheet directly through the Google Sheets API instead of a downloaded file.
