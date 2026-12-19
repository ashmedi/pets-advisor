# Pets Advisor – Iteration 1b: test data generator

**Goal:** generate realistic, clearly fake providers as an `.xlsx` file in exactly the format of the team's sheet, import them with the normal importer, and remove them again with one command. Optionally include deliberately broken rows to test the import report.

**Builds on:** iteration 1 (`docs/specs/iteration-1-data-import.md`). That iteration must be finished and accepted first.

---

## 1. Rules for Claude Code

The rules from iteration 1 apply:

- Work in the order of section 5, and stop at every **CHECKPOINT**.
- Ask instead of assuming.
- Give commands that work in Windows PowerShell.
- Never commit secrets.

## 2. Decisions already made

| Topic | Decision |
|---|---|
| Where test data lives | **The same Supabase project as real data**, clearly marked |
| How test rows are marked | `id` ≥ **900000**, and `name` starts with `[TEST] ` |
| Generator output | An `.xlsx` with a `providers` sheet identical in format to the team's sheet, imported with `npm run import` |
| Size | Set with `--count` |
| Locations | Several cities in several countries and time zones (list in 4.1, editable) |
| Types | Mostly vets (`--vet-share`, default `0.8`), the rest spread across the other types |
| Broken rows | Optional (`--broken N`), each with one known defect, listed in a separate file |
| Removal | `npm run test-data:clean` deletes all test providers |

## 3. Changes to the importer (required so test and real data don't interfere)

Today the importer deactivates every active provider that is missing from the file. Unchanged, a test file would deactivate all real providers. Make these changes.

### 3.1 Migration `npx supabase migration new test_data_scope`

1. Add to `providers`:
   ```sql
   alter table public.providers
     add column is_test boolean generated always as (id >= 900000) stored;
   create index providers_is_test_idx on public.providers (is_test);
   ```
2. Replace `apply_provider_import` with `apply_provider_import(p_run_id bigint, p_rows jsonb, p_scope text, p_keep_ids integer[] default '{}')`:
   - `p_scope` is `'real'` or `'test'`. Any other value raises an error.
   - Deactivation only considers providers in the same scope: `is_test = (p_scope = 'test')`.
   - Everything else is unchanged.
   - Drop the old version (`p_run_id, p_rows, p_keep_ids`), and keep the same `security definer`, `search_path`, `revoke` and `grant` as before.
3. Add to `import_runs`: `scope text check (scope in ('real','test'))`.

### 3.2 Importer logic

- **New validation error:**
  - `id` ≥ 900000 and `name` does not start with `[TEST] ` → error `test id range requires a "[TEST] " name prefix`.
  - `id` < 900000 and `name` starts with `[TEST]` → the same kind of error, the other way round.
- **Scope of a file:**
  - all valid rows have ids ≥ 900000 → scope `test`
  - all valid rows have ids < 900000 → scope `real`
  - both kinds → abort before writing: `File mixes real and test providers. Import them separately.`
- The 50% safety check counts only active providers **in the file's scope**.
- The report header shows the scope: `Scope: TEST` or `Scope: REAL`.
- A test file is never sent to Nominatim, whatever the options.
- Add tests for these rules.

## 4. The generator

**Command:**

```
npm run generate:test-data -- --count <n> [--seed <n>] [--vet-share <0–1>] [--broken <n>] [--out <path>]
```

| Option | Default | Meaning |
|---|---|---|
| `--count` | required | Number of **valid** providers, 1–5000 |
| `--seed` | `42` | Same seed and options give an identical file when generated on the same day (`last_verified` depends on the date) |
| `--vet-share` | `0.8` | Share of valid providers that are vets |
| `--broken` | `0` | Number of extra broken rows (on top of `--count`) |
| `--out` | `data/test-providers.xlsx` | Output file. Refuse to overwrite an existing file unless `--overwrite` is given |

**Implementation:**

- Code lives in `scripts/generate/`, with these scripts in `package.json`:
  - `"generate:test-data": "tsx scripts/generate/index.ts"`
  - `"test-data:clean": "tsx scripts/generate/clean.ts"`
- Use `@faker-js/faker` (dev dependency) with the locale matching each city, seeded from `--seed`. Use one seeded random source for everything, so output is reproducible. Never use `Math.random()`.
- Write the file with `exceljs`.
  - Sheet `providers`, with exactly the header columns of iteration 1, section 4.
  - Multi-select cells written as `dog, cat`.
  - `postal_code` written as text.
  - `last_verified` written as a date.
- Ids: valid rows get `900001`, `900002`, … Broken rows continue after them.
- Print a summary at the end:
  - rows per city and per type
  - the share of 24-hour vets
  - the number of broken rows
  - the output path

### 4.1 Cities

Keep the list in `scripts/generate/cities.ts` so it can be edited without touching the generator. Each city has: `city, country, region (optional), timezone, lat, lng, radiusKm, weight, fakerLocale, phoneCountryCode, postalCodePattern`.

| City | country | timezone | lat, lng | weight | faker locale | phone code | postal pattern |
|---|---|---|---|---|---|---|---|
| Kraków | PL | Europe/Warsaw | 50.0614, 19.9366 | 20 | pl | 48 | `##-###` |
| Warszawa | PL | Europe/Warsaw | 52.2297, 21.0122 | 25 | pl | 48 | `##-###` |
| Wrocław | PL | Europe/Warsaw | 51.1079, 17.0385 | 12 | pl | 48 | `##-###` |
| Poznań | PL | Europe/Warsaw | 52.4064, 16.9252 | 10 | pl | 48 | `##-###` |
| Gdańsk | PL | Europe/Warsaw | 54.3520, 18.6466 | 8 | pl | 48 | `##-###` |
| London | GB | Europe/London | 51.5074, −0.1278 | 8 | en_GB | 44 | `SW1A #AA` style, any valid-looking format |
| Lisbon | PT | Europe/Lisbon | 38.7223, −9.1393 | 5 | pt_PT | 351 | `####-###` |
| Helsinki | FI | Europe/Helsinki | 60.1699, 24.9384 | 5 | fi | 358 | `00###` |
| New York | US | America/New_York | 40.7128, −74.0060 | 7 | en_US | 1 | `10###` |

- `radiusKm` is 6 for every city.
- `region` is `NY` for New York and empty for the others.
- Pick each provider's city by weight.

### 4.2 Valid rows: what to generate

Every valid row must pass the importer's validation with **no errors**. Warnings are allowed only where listed below.

**All types:**

| Column | Rule |
|---|---|
| `name` | `[TEST] ` plus a plausible local-language business name, e.g. `[TEST] Przychodnia Weterynaryjna Pod Lipami`, `[TEST] Tierklinik am Park` style for the locale, `[TEST] Riverside Animal Clinic`. Use a small list of name patterns per language plus faker words. For locales without a pattern list, use the English patterns |
| `country`, `city`, `region`, `timezone` | From the city |
| `street_address`, `postal_code` | Faker street address in the locale. Postal code from the city's pattern |
| `latitude`, `longitude` | A uniformly random point within `radiusKm` of the city centre (use correct conversion from km to degrees, including the longitude correction by latitude). Rounded to 6 decimals. Because coordinates are in the file, the importer makes **no Nominatim calls** |
| `phone` | Clearly fake: `+<phoneCountryCode>000` followed by random digits, 11–12 digits in total after the `+`. It must match `^\+[1-9]\d{6,14}$` |
| `email` | `<slug>@example.com` |
| `website` | `https://<slug>.example.com` (example.com is reserved for testing). Empty for 30% of rows |
| `profile_url`, `booking_url` | `https://example.com/profile/<id>`, `https://example.com/book/<id>`, each for 20% of rows, otherwise empty |
| `languages` | The local language code, plus `en` for 40% of non-English cities |
| `last_verified` | Random date within the 365 days before the generation date |

**Vets:**

| Column | Distribution |
|---|---|
| `species` | `dog, cat` for 95%. Add `rabbit` and/or `rodent` for 40%. 10% are exotic clinics with `bird`, `reptile`, `ferret` and `other_exotic` mixed in |
| `specialties` | `general_practice` for 90%, plus 0–2 others. Exotic clinics always include `exotic_animals`. About 10% are specialist clinics with 2–4 specialties and no `general_practice` |
| `is_24h` | `yes` for 10%, otherwise `no` |
| `accepts_emergencies` | `yes` for all 24-hour clinics and for 30% of the others, otherwise `no` |
| `home_visits` | `yes` for 20% |
| `services` | Empty |
| `hours_mon` … `hours_fri` | 24h clinics: `00:00-24:00` every day. Others pick one pattern per clinic: `08:00-18:00` (40%), `09:00-17:00` (25%), `08:00-12:00,14:00-19:00` (15%), `10:00-20:00` (15%), `18:00-02:00` overnight (5%) |
| `hours_sat` | Non-24h: `09:00-13:00` for 50%, otherwise `closed` |
| `hours_sun` | Non-24h: `10:00-14:00` for 5%, otherwise `closed` |
| `hours_notes` | `Closed on public holidays` for 30%, otherwise empty |
| Incomplete vets | 5% of vets: leave `phone` empty, **or** leave all hours empty (choose one at random; 24-hour clinics always lose the phone, because missing hours raise no warning for them). These produce the importer's completeness **warnings** by design |

**Other types** (share `1 − vet-share`, split evenly across `groomer, behaviorist, trainer, pet_sitter, pet_hotel, pet_cemetery`):

| Type | `services` | Notes |
|---|---|---|
| groomer | `grooming` | |
| behaviorist | `behavior_consultation`, plus `training` for half | |
| trainer | `training` | |
| pet_sitter | 1–3 of `dog_walking, home_visits, overnight_care` | **No** `street_address`, `postal_code`, `latitude` or `longitude`. `service_area` like `<city> centre and surroundings`. This matches real sitters and produces the importer's "no street address" warning by design |
| pet_hotel | `boarding` | |
| pet_cemetery | `burial`, plus `cremation` for half | |

Other types get `species` (`dog, cat`, sometimes more), weekday hours `09:00-17:00`, `closed` at weekends, and no `specialties`. `is_24h` and `accepts_emergencies` are empty.

### 4.3 Broken rows (`--broken N`)

Broken rows are appended after the valid rows. Cycle through the defects below in order, so `--broken 13` includes each defect once. Each broken row is otherwise a valid vet row with exactly one defect.

| # | Defect | Expected importer result |
|---|---|---|
| 1 | `name` empty | error, row skipped |
| 2 | `country` = `Poland` | error, row skipped |
| 3 | `timezone` = `Europe/Krakow` | error, row skipped |
| 4 | `type` = `doctor` | error, row skipped |
| 5 | `id` = `abc` | error, row skipped |
| 6 | `id` duplicates the id of defect 4's row | error on **both** rows |
| 7 | `name` without the `[TEST] ` prefix | error, row skipped |
| 8 | `phone` = `123` | warning, phone empty |
| 9 | `hours_mon` = `8-18` | warning, Monday empty |
| 10 | `hours_tue` = `08:00-14:00,12:00-18:00` (overlap) | warning, Tuesday empty |
| 11 | `species` = `dog, dragon` | warning, `dragon` dropped |
| 12 | `website` = `[link do profilu]` | warning, website empty |
| 13 | `latitude` set, `longitude` empty | warning, both empty |

Next to the output file, write `<out>.expected.json`: one entry per broken row with `row` (spreadsheet row number), `id` as written, `defect` and `expected` (`error` or `warning`). The user can compare it with the import report.

### 4.4 Cleanup: `npm run test-data:clean`

- Without options, print how many test providers exist (active and inactive) and change nothing.
- With `--yes`, delete all providers where `is_test = true`. Their opening hours go with them through the existing cascade. Print the count.
- Never touch providers where `is_test = false`.
- Keep `import_runs` rows: they're history.

## 5. Steps

1. **Importer changes (section 3).** Write the migration, and the user runs `npx supabase db push`. Update the importer and add tests. `npm test` and `npm run typecheck` pass.
   **CHECKPOINT 1.**
2. **Generator (4.1–4.3).** Add tests:
   - The same seed and options produce byte-identical cell contents.
   - `--count` is respected.
   - All valid rows pass the importer's validator with zero errors. Reuse the importer's parsing code; do not duplicate it.
   - Each broken row produces exactly the result listed in 4.3.
   - All phones start with `+<code>000`, and all emails and websites use `example.com`.

   **CHECKPOINT 2.** Show the generator summary for `--count 200 --broken 13`.
3. **Cleanup command (4.4)** and a section in `README.md` explaining the generator and cleanup.
   **CHECKPOINT 3.**
4. **Run it end to end with the user** (section 6).
   **CHECKPOINT 4.**

## 6. Acceptance checks

- [ ] `npm run generate:test-data -- --count 200 --broken 13` creates the file and `.expected.json`. Running it again with `--overwrite` gives identical cells.
- [ ] A dry-run import shows `Scope: TEST`, 200 valid rows plus the broken rows, and errors and warnings matching `.expected.json`. Expected warnings for incomplete vets and sitters also appear.
- [ ] The real import makes **0 Nominatim calls**.
- [ ] Data is spread across cities and time zones:
  ```sql
  select country, city, timezone, count(*) from providers where is_test group by 1,2,3 order by 4 desc;
  ```
- [ ] Generate with `--count 100` (same seed, `--overwrite`) and import. Use `--force` for this import if the previous one included broken rows, because more than 50% of test providers are deactivated. Ids 900101–900200 are deactivated, and **no real provider** changed (`select count(*) from providers where not is_test and not is_active;` is unchanged).
- [ ] Importing the real sheet afterwards deactivates no test provider.
- [ ] A file mixing real and test ids is refused before anything is written.
- [ ] `npm run test-data:clean` shows the count. `npm run test-data:clean -- --yes` deletes only test providers. Real providers and their opening hours are untouched.
- [ ] `npm test` and `npm run typecheck` pass.

## 7. Note for later iterations

Search and the web app must exclude `is_test = true` by default, unless a test mode is explicitly switched on. Iteration 2's spec will include this.
