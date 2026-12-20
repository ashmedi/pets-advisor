# Pets Advisor – instructions

1. [One-time setup](#1-one-time-setup)
2. [Import real data](#2-import-real-data)
3. [Generate and import test data](#3-generate-and-import-test-data)
4. [Remove test data](#4-remove-test-data)
5. [How to read the import report](#5-how-to-read-the-import-report)
6. [Search for vets](#6-search-for-vets)
7. [Search endpoint](#7-search-endpoint)
8. [Run the chat and review conversations](#8-run-the-chat-and-review-conversations)

All commands are for **Windows PowerShell** and are run in the `pets-advisor` folder:

```powershell
cd D:\dev\pets-advisor
```

Use your own path if the project is somewhere else.

---

## 1. One-time setup

Do this once on each computer that runs imports.

1. Install **Node.js 20 or newer**. Check with `node -v`.
2. Install the project's packages:

   ```powershell
   npm install
   ```

3. Create your settings file:

   ```powershell
   Copy-Item .env.example .env.local
   notepad .env.local
   ```

   | Variable | Where to find it |
   |---|---|
   | `SUPABASE_URL` | Supabase dashboard → *Project Settings → API Keys* → Project URL |
   | `SUPABASE_SECRET_KEY` | Same page: the **secret key** (`sb_secret_…`), or the legacy `service_role` key |
   | `NOMINATIM_EMAIL` | A contact email, sent to the map service that looks up addresses |

   The secret key gives full access to the database. Keep it only in `.env.local`. Never put it in code, git, chat or email.

### Database changes

Needed for the first setup of a project, and whenever a new file appears in `supabase\migrations\`. One person does this for the whole team.

```powershell
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

`<project-ref>` is the `xxxx` part of `https://xxxx.supabase.co`. `link` asks for the database password.

---

## 2. Import real data

### Rules for editing the sheet

1. **Edit data only in the shared Google Sheet**, not in Excel. Excel rejects cells with several selected values.
2. **Never change or reuse an `id`.** A new provider gets the next unused number, also counting removed providers. Ids of **900000 and above are reserved for test data**, and names must not start with `[TEST]`.
3. **To remove a provider, delete its row.** The provider is marked inactive and nothing is lost. To bring it back, add the row again with the same `id`.
4. **Do not leave empty rows between providers.** The import stops reading at the first completely empty row, so every provider below it would be marked inactive.
5. Do not rename or delete the column headers or the `providers` sheet. Other sheets are ignored.

### Steps

1. In Google Sheets, choose **File → Download → Microsoft Excel (.xlsx)**.
2. Save the file into the `data\` folder of the project. Create the folder if it does not exist.
3. Do a **dry run**. It shows what would happen and changes nothing:

   ```powershell
   npm run import -- --file data/<file>.xlsx --dry-run
   ```

   Replace `<file>` with your file name. If the name contains spaces, use quotes: `"data/pets advisor.xlsx"`.
4. Read the report ([section 5](#5-how-to-read-the-import-report)). Check that it says `Scope: REAL`, and look at the `Deactivated` number.
5. Fix errors in the Google Sheet, download the file again and repeat the dry run.
6. Run the real import:

   ```powershell
   npm run import -- --file data/<file>.xlsx
   ```

7. Check that the report says `APPLIED`.

### Options

| Option | What it does |
|---|---|
| `--dry-run` | Shows the report and changes nothing |
| `--no-geocode` | Imports without looking up addresses. Existing coordinates are kept |
| `--force` | Allows a run that would deactivate more than 50% of active providers. Use only if you really intend that |

---

## 3. Generate and import test data

Test data is made-up providers for trying things out. It lives in the **same database** as real data, and is marked by ids of 900000 and above and names starting with `[TEST] `. Importing test data never deactivates real providers, and the other way round.

### 3.1 Generate the file

```powershell
npm run generate:test-data -- --count 200
```

This writes `data\test-providers.xlsx` and prints how many providers there are per city and type.

| Option | Default | Meaning |
|---|---|---|
| `--count <n>` | required | Number of valid providers, 1–5000 |
| `--seed <n>` | `42` | The same seed and options give the same data when generated on the same day. Change it to get different data |
| `--vet-share <0–1>` | `0.8` | Share of providers that are vets |
| `--broken <n>` | `0` | Extra rows with deliberate mistakes, to test the report. `13` gives one of each |
| `--out <path>` | `data/test-providers.xlsx` | Output file |
| `--overwrite` | off | Replace the output file if it already exists |

Cities are listed in `scripts\generate\cities.ts` and can be edited there.

### 3.2 Import it

1. Dry run:

   ```powershell
   npm run import -- --file data/test-providers.xlsx --dry-run
   ```

2. Check that the report says `Scope: TEST`.
3. Import:

   ```powershell
   npm run import -- --file data/test-providers.xlsx
   ```

Test files are never sent to the map service, so `Nominatim calls` is always 0. Their coordinates come from the file.

### 3.3 Broken rows

```powershell
npm run generate:test-data -- --count 200 --broken 13 --overwrite
```

Broken rows come after the valid ones. The file `data\test-providers.xlsx.expected.json` lists each one with its row number, the mistake and whether the report should show an error or a warning:

| # | Mistake | Expected result |
|---|---|---|
| 1 | Empty name | error |
| 2 | Country `Poland` | error |
| 3 | Time zone `Europe/Krakow` | error |
| 4 | Type `doctor` | error |
| 5 | Id `abc` | error |
| 6 | Same id as row 4 of this list | error on both rows |
| 7 | Name without `[TEST] ` | error |
| 8 | Phone `123` | warning (also `vet without phone`) |
| 9 | Monday hours `8-18` | warning |
| 10 | Overlapping Tuesday hours | warning |
| 11 | Species `dragon` | warning |
| 12 | Website `[link do profilu]` | warning |
| 13 | Latitude without longitude | warning |

A few valid rows also have warnings on purpose: `vet without phone`, `vet without opening hours`, and `no street_address` for pet sitters.

With `--count 200 --broken 13` the report shows 213 rows read, 206 imported and 7 skipped.

### 3.4 Replacing test data with a smaller set

Test providers missing from a new test file are marked inactive. If that is more than half of the active test providers (and there are at least 10), the import is **aborted**. This happens, for example, when you import 100 providers after 206.

Either remove the old test data first ([section 4](#4-remove-test-data)), or check the dry run shows `Scope: TEST` and add `--force`:

```powershell
npm run generate:test-data -- --count 100 --overwrite
npm run import -- --file data/test-providers.xlsx --dry-run
npm run import -- --file data/test-providers.xlsx --force
```

---

## 4. Remove test data

1. See how many test providers there are. This changes nothing:

   ```powershell
   npm run test-data:clean
   ```

2. Delete them:

   ```powershell
   npm run test-data:clean -- --yes
   ```

This **permanently deletes** all test providers, active and inactive, with their opening hours. Real providers are not touched. The history of import runs is kept.

The files in `data\` stay. To delete them too:

```powershell
Remove-Item data\test-providers.xlsx, data\test-providers.xlsx.expected.json
```

---

## 5. How to read the import report

Every run prints a report and saves it in the `reports\` folder.

```
Import report – data/<file>.xlsx – <date and time> – DRY RUN
Scope: REAL
Rows read: 5 | imported: 5 | skipped: 0
Geocoded: 3 would be geocoded, 0 reused, 0 not found, 2 without street address | Nominatim calls: 0
Deactivated: 0 | Reactivated: 0
```

### 5.1 The top lines

| In the report | Meaning |
|---|---|
| `DRY RUN` | Nothing was changed. "imported" means "would be imported" |
| `APPLIED` | The changes are in the database |
| `ABORTED` or `FAILED` | Nothing was changed. The reason is shown |
| `A REAL RUN WOULD ABORT` | Shown in a dry run. Solve the problem before the real import |
| `Scope: REAL` / `TEST` | Real providers or test data. `MIXED` (both) and `NONE` (no valid rows) cannot be imported |
| `Rows read` | Rows in the sheet, up to the first empty one |
| `imported` / `skipped` | Rows accepted / rows with errors |
| `would be geocoded`, `new` | Addresses to be looked up / looked up and found |
| `reused` | Address unchanged since the last import, so stored coordinates are used |
| `not found` | The map service does not know the address |
| `failed` | Lookup failed because of the network or the service. Retried next run |
| `not attempted` | Lookup skipped (test data or `--no-geocode`) |
| `without street address` | No street, so no coordinates |
| `Nominatim calls` | Addresses actually sent to the map service |
| `Deactivated` / `Deactivated ids` | Providers no longer in the file. **Check these before a real import** |
| `Reactivated` | Inactive providers that are back |
| `Kept unchanged because their row has errors` | These providers keep their old data until the row is fixed |

Row numbers are the row numbers you see in the sheet (the header is row 1).

### 5.2 Errors: the row is not imported

An existing provider with an error in its row stays as it was. The exception: if its `id` is missing or not a number, the import cannot tell which provider it is and **marks it inactive**.

| Message | What to do |
|---|---|
| `… is missing` | `id`, `type`, `name`, `country`, `city` and `timezone` are required |
| `id … is not a positive integer` | Use a whole number such as `12` |
| `id … is used on rows …` | Give the newer provider an unused number |
| `type … is not one of` | Choose one of the listed types |
| `country … is not a 2-letter code` | Write `PL`, not `Poland` |
| `timezone … is not a valid time zone` | Use a name such as `Europe/Warsaw` |
| `test id range requires a "[TEST] " name prefix` | Real providers need an id below 900000 |
| `the "[TEST]" name prefix is only allowed …` | Remove `[TEST]` from a real provider's name |

### 5.3 Warnings: the row is imported, but check it

A value that is not valid is left empty in the database.

| Message | What to do |
|---|---|
| `vet without …` | Information pet owners need is missing. Add it when you can |
| `no street_address, so no coordinates` | Expected without a fixed address. Otherwise add the street, or latitude and longitude |
| `address not found by Nominatim` | Check street, city and postal code. If correct, add latitude and longitude. The address is not looked up again until it changes |
| `geocoding failed … will be retried` | Run the import again later |
| `latitude … and longitude … ignored` | Fill in both or neither, with a dot for decimals: `50.0505` |
| `phone … is not in international format` | Write it like `+48 12 345 67 89`. Format the column as plain text so `+` is kept |
| `… is not an email address` | Correct the email |
| `… is not an http(s) URL` | Use an address starting with `https://`, or leave empty |
| `unknown value "…"` | Choose a value from the dropdown |
| `… is not yes or no` | Write `yes`, `no` or nothing |
| `invalid opening hours`, `overlapping opening hours`, `opening and closing time are the same` | Write `closed`, `08:00-16:00`, `08:00-12:00,14:00-18:00`, or `00:00-24:00` for all day |
| `last_verified … is not a date` | Write `YYYY-MM-DD` |
| `extra column "…" ignored` | The import does not use this column |

### 5.4 When a command stops

| Message | What to do |
|---|---|
| `the run would deactivate … (more than 50%)` | Check you chose the right file and there are no empty rows. Add `--force` only if the removal is intended |
| `File mixes real and test providers` | Import real and test providers from separate files |
| `no valid rows` | Every row has an error, or the sheet is empty |
| `Missing columns in "providers"` | Restore the renamed or deleted column header |
| `Check .env.local` | Complete the setup in section 1 |
| `… already exists. Add --overwrite` | Add `--overwrite`, or choose another `--out` |
| `Could not read providers from Supabase` or `Could not count test providers` | Check the internet connection and `.env.local`. After an update of the project, run `npx supabase db push` |

---

## 6. Search for vets

A command for checking by hand what the search finds. It changes nothing.

```powershell
npm run search -- --near "Kazimierz, Kraków" --species cat --open-now
```

The options are listed in [README.md](../README.md#searching-vets). To search test data, add `--include-test`.

- **Times:** `--open-at "2026-12-20T18:00" --tz Europe/Warsaw` means 18:00 in Warsaw. Without an offset or `--tz` the command stops.
- **Open until:** the local time of the vet. It is shown only when you filter by time.
- **Hours that day:** `closed` can also mean that the hours for that day are not filled in.
- **No match within 50 km:** the nearest match farther away is named instead.

---

## 7. Search endpoint

An HTTPS address that other programs can use to search for vets. It only searches; it cannot change data.

```
https://<project-ref>.supabase.co/functions/v1/search-vets
```

### 7.1 Set up (once)

1. Create an API key, save it in `.env.local` and give it to the function. Run all lines together:

   ```powershell
   $bytes = New-Object byte[] 32
   [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
   $key = -join ($bytes | ForEach-Object { $_.ToString('x2') })
   Add-Content -Path .env.local -Value "`r`nSEARCH_API_KEY=$key" -Encoding ascii
   npx supabase secrets set "SEARCH_API_KEY=$key"
   ```

2. Deploy the function (no Docker needed):

   ```powershell
   npx supabase functions deploy search-vets --use-api
   ```

Deploy again whenever files in `supabase\functions\` change. The database migrations (section 1) must be applied too.

### 7.2 Call it

```powershell
$key = (Get-Content .env.local | Where-Object { $_ -like 'SEARCH_API_KEY=*' } | Select-Object -Last 1).Split('=', 2)[1]
$url = 'https://<project-ref>.supabase.co/functions/v1/search-vets'

Invoke-RestMethod "$($url)?lat=50.0513&lng=19.9449&species=cat&open_now=true&include_test=true" -Headers @{ 'x-api-key' = $key } | ConvertTo-Json -Depth 5
```

More examples for the part after `?`:

| Search | Query |
|---|---|
| Open at a time | `lat=50.05&lng=19.94&open_at=2026-12-20T18:00%2B01:00` |
| Emergency, for a dog | `lat=50.05&lng=19.94&mode=emergency&species=dog` |
| Home visits, English | `lat=50.05&lng=19.94&home_visits=yes&languages=en` |

In a URL, write the `+` of a time offset as `%2B`. All parameters are listed in the [endpoint specification](specs/iteration-2b-search-endpoint.md).

### 7.3 Errors

| Status | What to do |
|---|---|
| 400 | Read the `error` message and correct the request |
| 401 | Send the right key in the `x-api-key` header |
| 404 | Deploy the function (7.1) and check the address |
| 500 `the endpoint is not configured` | Set the `SEARCH_API_KEY` secret (7.1) |
| 500 `search failed` | See the function's logs in the Supabase dashboard under *Edge Functions*. Check that migrations are applied |

### 7.4 Keeping the key safe

Give the key only to people and server programs that need it. Never put it in git, chat or a web page. To replace it, repeat step 1 of 7.1; the old key stops working.

---

## 8. Run the chat and review conversations

The settings it needs, and how to switch the AI provider, are in the [README](../README.md#chat).

### 8.1 Run it on your computer

1. Start it:

   ```powershell
   npm run dev
   ```

2. Open http://localhost:3000. Stop it with **Ctrl + C**.

Polish characters need the Windows layout **Polish (Programmers)** (switch with **Win + Space**) and the **right Alt** key.

### 8.2 Export stored conversations

1. Export everything, or only from a date (UTC):

   ```powershell
   npm run chats:export
   npm run chats:export -- --since 2026-12-01
   ```

2. Open `reports\chats-<today>.jsonl`. Each line is one conversation with its language, AI model and messages. Messages with `role` `tool` show what was searched (`tool_args`) and which vets came back (`tool_result`).
3. Delete the file after the review: it contains whatever users typed. A second export on the same day replaces it.
