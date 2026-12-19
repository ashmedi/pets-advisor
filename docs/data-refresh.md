# How to update provider data

This guide is for the team. It explains how to get changes from the shared Google Sheet into the database.

Before your first import, the computer needs a one-time setup: see [README.md](../README.md). Ask a developer if you need help.

## Rules for editing the sheet

1. **Edit data only in the shared Google Sheet**, not in Excel. Excel rejects cells with several selected values.
2. **Never change or reuse an `id`.** A new provider gets the next unused number. Also never reuse the number of a provider you removed.
3. **To remove a provider, delete its row.** The provider is marked inactive and nothing is lost. To bring it back, add the row again with the same `id`.
4. **Do not leave empty rows between providers.** The import stops reading at the first completely empty row, so every provider below it would be marked inactive.
5. Do not rename or delete the column headers, or the `providers` sheet.

Only the `providers` sheet is imported. Other sheets are ignored.

## How to import

1. In Google Sheets, choose **File → Download → Microsoft Excel (.xlsx)**.
2. Save the file into the `pets-advisor\data\` folder.
3. Open PowerShell in the `pets-advisor` folder and do a **dry run**. It shows what would happen and changes nothing. Replace `<file>` with your file name:

   ```powershell
   npm run import -- --file data/<file>.xlsx --dry-run
   ```

   If the file name contains spaces, put quotes around the path: `"data/pets advisor.xlsx"`.
4. Read the report. Fix any errors in the Google Sheet, download the file again and repeat the dry run.
5. When the report looks right, run the same command without `--dry-run`:

   ```powershell
   npm run import -- --file data/<file>.xlsx
   ```

Each report is also saved in the `reports\` folder.

## How to read the report

```
Import report – data/<file>.xlsx – <date and time> – DRY RUN
Rows read: 5 | imported: 5 | skipped: 0
Geocoded: 3 would be geocoded, 0 reused, 0 not found, 2 without street address | Nominatim calls: 0
Deactivated: 0 | Reactivated: 0
```

| In the report | Meaning |
|---|---|
| `DRY RUN` | Nothing was changed. In a dry run, "imported" means "would be imported" |
| `APPLIED` | The changes are in the database |
| `ABORTED` or `FAILED` | Nothing was changed. The reason is shown in the report |
| `skipped` | Rows with errors |
| `Geocoded` | Addresses turned into map coordinates. "Reused" means the address has not changed since the last import. "Nominatim calls" is how many addresses were sent to the map service |
| `Deactivated` | Providers that are no longer in the sheet. **Check this number and the listed ids before the real import** |
| `Reactivated` | Inactive providers that are back in the sheet |
| `Kept unchanged because their row has errors` | These providers keep their old data until you fix their row |

Row numbers in the report are the row numbers you see in the sheet.

## Errors: the row is not imported

Fix these in the sheet. An existing provider with an error in its row stays as it was. The exception: if its `id` is missing or not a number, the import cannot tell which provider it is and **marks it inactive**.

| Message | What to do |
|---|---|
| `… is missing` | Fill in the cell. `id`, `type`, `name`, `country`, `city` and `timezone` are required |
| `id … is not a positive integer` | Use a whole number such as `12` |
| `id … is used on rows …` | Two rows have the same `id`. Give the newer provider an unused number |
| `type … is not one of` | Choose one of the types listed in the message |
| `country … is not a 2-letter code` | Write `PL` or `US`, not `Poland` |
| `timezone … is not a valid time zone` | Use a name such as `Europe/Warsaw` or `America/New_York` |

## Warnings: the row is imported, but check it

A value that is not valid is left empty in the database.

| Message | What to do |
|---|---|
| `vet without …` | Information a pet owner needs is missing. Add it when you can |
| `no street_address, so no coordinates` | Expected for providers without a fixed address. Otherwise add the street, or latitude and longitude |
| `address not found by Nominatim` | Check the spelling of the street, city and postal code. If it is correct, add latitude and longitude. The same address is not searched again until you change it |
| `geocoding failed … will be retried` | The map service or your internet connection had a problem. Run the import again later |
| `latitude … and longitude … ignored` | Fill in both or neither. Use a dot for decimals, for example `50.0505` |
| `phone … is not in international format` | Start with `+` and the country code, for example `+48 12 345 67 89`. In Google Sheets, format the column as plain text so the `+` is kept |
| `… is not an email address` | Correct the email |
| `… is not an http(s) URL` | Use a full address starting with `https://`, or leave the cell empty. Do not leave placeholder text |
| `unknown value "…"` | Choose one of the values in the dropdown |
| `… is not yes or no` | Write `yes` or `no`, or leave empty |
| `invalid opening hours`, `overlapping opening hours`, `opening and closing time are the same` | Write `closed`, or times such as `08:00-16:00` or `08:00-12:00,14:00-18:00`. For all day, write `00:00-24:00` |
| `last_verified … is not a date` | Write the date as `YYYY-MM-DD`, for example `2026-12-19` |
| `extra column "…" ignored` | The import does not use this column. No action needed if you added it on purpose |

## If the import stops

| Message | What to do |
|---|---|
| `the run would deactivate … (more than 50%)` | More than half of the providers would become inactive. Check that you downloaded the right file and that there are no empty rows. Only if the removal is intended, run the command again with `--force` added |
| `no valid rows` | Every row has an error, or the sheet is empty. Check the file |
| `Missing columns in "providers"` | A column header was renamed or deleted. Restore it |
| `Check .env.local` | The setup on this computer is incomplete. Ask a developer |
