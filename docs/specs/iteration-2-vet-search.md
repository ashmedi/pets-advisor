# Pets Advisor – Iteration 2: vet search (no AI yet)

**Goal:** a database function that finds the right vets for a request, which the chat (iteration 3) will call as its tool, and a command for testing it by hand. It covers the two chosen features: **vet filters** and **emergency mode**.

**Builds on:** iterations 1 and 1b. Both must be finished and accepted first.

**Not in this iteration:** AI, chat, web UI, turning place names into coordinates for the chat, public access to the data.

---

## 1. Rules for Claude Code

The rules from iteration 1 apply:

- Work in the order of section 5, and stop at every **CHECKPOINT**.
- Ask instead of assuming.
- Give commands that work in Windows PowerShell.
- Never commit secrets.

An HTTP endpoint for the search was added afterwards: `iteration-2b-search-endpoint.md`.

## 2. Decisions already made

| Topic | Decision |
|---|---|
| Results | Up to **3**, sorted by **distance** (closest first) |
| Radius | Nearest matches first, growing outwards up to a maximum of **50 km** |
| Nothing within the maximum | Return no regular results, plus the **single nearest match beyond 50 km**, flagged, so the AI can say so honestly |
| "Open at a time" | The vet must be **open at that exact moment** in its own time zone. Example: a request for 18:00 matches a vet open 17:00–19:00, and not one open 18:30–21:00 |
| Emergency mode | The vet must be **open right now** and either be a 24-hour clinic **or** accept emergencies |
| Who is searched | Only active vets with coordinates. Test providers (`is_test`) are excluded unless explicitly included |
| Where the logic lives | A Postgres function called through `supabase.rpc`, so the chat server can use it unchanged |

## 3. The search function

### 3.1 Signature

Create it in a new migration: `npx supabase migration new vet_search`.

```
public.search_vets(
  p_lat            double precision,           -- required
  p_lng            double precision,           -- required
  p_mode           text default 'standard',    -- 'standard' | 'emergency'
  p_open_at        timestamptz default null,   -- standard mode: null = no time filter
  p_species        text[] default '{}',
  p_specialties    text[] default '{}',
  p_home_visits    boolean default null,       -- null = don't filter
  p_languages      text[] default '{}',
  p_limit          integer default 3,          -- 1–10
  p_max_radius_km  double precision default 50,-- 1–200
  p_include_test   boolean default false
) returns jsonb
```

- `language sql` or `plpgsql`, `stable`, `set search_path = public, extensions`.
- Revoke execute from `public, anon, authenticated`. Grant execute to `service_role`.
- Raise a clear error for invalid input:
  - `p_lat` outside −90…90, `p_lng` outside −180…180
  - an unknown `p_mode`
  - `p_limit` or `p_max_radius_km` out of range
  - a value in `p_species` or `p_specialties` that is not in the allowed lists from iteration 1
  - a language code not matching `^[a-z]{2}$`

### 3.2 Which providers match

A provider matches when **all** of these hold:

1. `type = 'vet'` and `is_active = true` and `location is not null`.
2. `p_include_test` is true, or `is_test = false`.
3. **Species:** `species @> p_species` (the vet treats **every** requested species). Vets with an empty `species` list never match a species filter.
4. **Specialties:** `specialties @> p_specialties`.
5. **Home visits:** if `p_home_visits` is not null, `home_visits = p_home_visits`.
6. **Languages:** if `p_languages` is not empty, `languages && p_languages` (speaks **at least one**).
7. **Time:**
   - **Standard mode with `p_open_at` set:** open at `p_open_at` (3.3).
   - **Standard mode with `p_open_at` null:** no time filter.
   - **Emergency mode:** `p_open_at` and `p_specialties` are ignored. The vet must be open at `now()` (3.3) **and** have `is_24h = true` or `accepts_emergencies = true`. `p_species` still applies, because a rabbit needs a clinic that treats rabbits.

### 3.3 "Open at a moment"

For provider `p` and moment `m`:

```
local     := m at time zone p.timezone            -- timestamp in the vet's local time
weekday   := extract(isodow from local)           -- 1 = Monday … 7 = Sunday
local_t   := local::time

open := exists (
  select 1 from provider_opening_hours h
  where h.provider_id = p.id
    and h.weekday   = weekday
    and h.opens_at <= local_t
    and local_t     < h.closes_at                 -- closes_at may be 24:00
)
```

- This works for overnight hours, because iteration 1 already stores them split at midnight.
- A vet with **no** opening-hours rows is never "open", including in emergency mode. The exception is `is_24h = true` with no hours rows, which counts as always open.
- Daylight saving time is handled by `at time zone`. The tests must cover it.

### 3.4 Distance and selection

- Distance: `extensions.st_distance(p.location, point)` in metres, where `point` is built from `p_lng, p_lat` with SRID 4326 as geography.
- Select the matching providers within `p_max_radius_km` (`st_dwithin`), order by distance and then `id`, and take `p_limit`.
- If none are found, also find the single nearest matching provider **without** the radius limit, and return it as `nearest_outside_radius`. Return `null` if nothing matches anywhere.

### 3.5 Result (contract for the AI tool in iteration 3)

```json
{
  "query": {
    "mode": "standard",
    "lat": 50.0513, "lng": 19.9449,
    "open_at": "2026-12-20T17:00:00Z",
    "species": ["cat"], "specialties": [], "home_visits": null, "languages": [],
    "limit": 3, "max_radius_km": 50, "include_test": false
  },
  "results": [
    {
      "id": 900042,
      "name": "[TEST] Przychodnia Weterynaryjna Pod Lipami",
      "distance_km": 0.4,
      "street_address": "ul. Józefa 12", "postal_code": "31-056", "city": "Kraków", "country": "PL",
      "latitude": 50.0511, "longitude": 19.9447,
      "timezone": "Europe/Warsaw",
      "phone": "+48000123456", "website": null, "booking_url": null,
      "species": ["dog", "cat"], "specialties": ["general_practice"], "languages": ["pl", "en"],
      "home_visits": false, "is_24h": false, "accepts_emergencies": true,
      "is_open_at_requested_time": true,
      "open_until_local": "2026-12-20T19:00:00",
      "hours_on_requested_day": "08:00-12:00, 14:00-19:00",
      "hours_notes": null
    }
  ],
  "nearest_outside_radius": null
}
```

- `distance_km` is rounded to 1 decimal.
- **`is_open_at_requested_time`:**
  - in emergency mode, always `true` for returned results
  - in standard mode with a time filter, always `true`
  - in standard mode without a time filter, `null`
- **`open_until_local`** is the end of the matching opening range, as a local timestamp with no offset.
  - If that range ends at `24:00` and the next day has a range starting at `00:00`, use the end of the next day's range. Look at most one day ahead.
  - For `is_24h` vets, `null`.
  - With no time filter, `null`.
- **`hours_on_requested_day`** lists the ranges for the local weekday of the requested moment (or of `now()` without a time filter), joined with `, `. It is `"closed"` when that day has none, and `null` when the vet has no hours data at all.
- `nearest_outside_radius` uses the same object shape as a result, or `null`.

## 4. Command for testing by hand

```
npm run search -- (--lat <n> --lng <n> | --near "<place>") [options]
```

| Option | Meaning |
|---|---|
| `--lat`, `--lng` | Search point |
| `--near "Kazimierz, Kraków"` | Turn a place into coordinates with Nominatim. Reuse the iteration 1 geocoding client, with its rate limit and contact email, through the free-text `q=` search. Print the resolved place and coordinates |
| `--open-at "2026-12-20T18:00"` | Moment to check. Accepts an ISO date-time with an offset (`…+01:00` or `…Z`), or without one when `--tz` is given |
| `--tz Europe/Warsaw` | Time zone for an `--open-at` with no offset. If `--open-at` has no offset and `--tz` is missing, exit with an error. Never guess the time zone |
| `--open-now` | Same as `--open-at` at the current moment |
| `--emergency` | Emergency mode. Cannot be combined with `--open-at`, `--open-now` or `--specialties` |
| `--species cat,rabbit`, `--specialties dermatology`, `--languages en`, `--home-visits yes\|no` | Filters |
| `--limit`, `--max-radius-km` | Defaults 3 and 50 |
| `--include-test` | Include test providers |
| `--json` | Print the raw function result instead of the table |

- Script: `"search": "tsx scripts/search/index.ts"`.
- It calls `search_vets` with the secret key from `.env.local`.
- **Default output** is a readable table: rank, name, distance, city, open until, today's hours, phone, and `24h` / `emergency` flags. When `nearest_outside_radius` is set, print a clear line instead: `No match within 50 km. Nearest match: <name>, <distance> km.`

## 5. Steps

1. **Migration with `search_vets` (section 3).** The user runs `npx supabase db push`.
   **CHECKPOINT 1.** Show the user the function definition before pushing.
2. **Database tests** in a separate suite: `npm run test:db`, using a separate vitest config so `npm test` stays offline.
   - Before the suite, delete and insert a **fixed fixture** of providers with ids **999001–999099**, names starting with `[TEST] `, and hand-set coordinates and hours. Delete it again after the suite, even when tests fail.
   - Never touch other rows.
   - Cases to cover:
     - Distance ordering, the limit of 3, and ties broken by `id`.
     - Matches between 5 km and 50 km are returned when nearer ones are missing.
     - Nothing within the radius → `results` is empty and `nearest_outside_radius` is set. Nothing anywhere → both empty or `null`.
     - Open at the moment: inside a range, exactly at `opens_at` (open), exactly at `closes_at` (closed), and between two ranges of a split day (closed).
     - Time zones: one moment that is inside opening hours for a Kraków vet but outside them for a London vet with the same local hours.
     - Daylight saving: the same local time in January and in July returns the same result.
     - Overnight: `20:00-02:00` on Monday is open on Tuesday at 01:00 local time, with `open_until_local` at 02:00 on Tuesday.
     - `24:00`: a vet open `08:00-24:00` is open at 23:59.
     - Emergency mode:
       - a 24-hour vet matches
       - an open vet that accepts emergencies matches
       - a closed vet that accepts emergencies does not
       - an open vet with `is_24h = false` and `accepts_emergencies = false` does not
     - Species and specialties filters (all must match), languages (any must match), home visits.
     - Never returned: inactive vets, vets without coordinates, non-vet types, and test vets unless `p_include_test`.
     - Invalid input raises errors.
   - Emergency tests depend on `now()`. Make them independent of the clock: give the fixture vets for these cases opening hours that cover the current local time, computed when the fixture is inserted, or `is_24h`.

   **CHECKPOINT 2.** `npm run test:db`, `npm test` and `npm run typecheck` pass.
3. **The `search` command (section 4)**, with unit tests for argument parsing (especially the `--open-at` / `--tz` rules and the incompatible options). Add a section to `README.md`.
   **CHECKPOINT 3.**
4. **Try it with the user on generated test data** (section 6).
   **CHECKPOINT 4.**

## 6. Acceptance checks with generated data

First import `npm run generate:test-data -- --count 500` (iteration 1b). Then:

- [ ] `npm run search -- --near "Kazimierz, Kraków" --species cat --open-now --include-test` returns up to 3 Kraków vets, closest first, all open now.
- [ ] The same search with `--open-at "<tomorrow>T18:00" --tz Europe/Warsaw` returns vets open at 18:00 tomorrow. Spot-check one result's hours in the database.
- [ ] `--species reptile` returns exotic clinics only.
- [ ] `--emergency --species dog` at night (or with the computed fixture) returns only 24-hour or emergency clinics that are open.
- [ ] A search from a point far from all cities (e.g. `--lat 50.0 --lng 30.0`) shows "No match within 50 km. Nearest match: …".
- [ ] The same Kraków search **without** `--include-test` returns no test vets.
- [ ] Searching from London at 18:00 London time uses London local hours, not Polish time.
- [ ] `npm test`, `npm run test:db` and `npm run typecheck` pass.

## 7. Notes for iteration 3

- **Resolve before the chat:** iteration 1 stores nothing both for a `closed` day and for an empty cell, so `hours_on_requested_day` says `"closed"` for a day whose hours are only unknown. Accepted for this iteration.
- The chat server calls `search_vets` with the secret key, **server-side only**.
- The AI tool will expose a subset of these parameters, with descriptions taken from section 3. `p_include_test` is never exposed to the AI; the server sets it from a test-mode switch.
- The AI converts phrases like "tomorrow after 6 PM" into `p_open_at` using the current date and the user's time zone, which the server provides.
