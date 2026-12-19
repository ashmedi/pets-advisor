# Pets Advisor – Iteration 2b: search endpoint

**Goal:** search for vets over HTTPS, without the database secret key.

**Builds on:** iteration 2 (`iteration-2-vet-search.md`).

**Not included:** place names (coordinates only), use from a browser (no CORS), per-caller keys, rate limiting.

## 1. Decisions

| Topic | Decision |
|---|---|
| Where it runs | Supabase Edge Function `search-vets` |
| Access | An own API key in the `x-api-key` header, stored as the function secret `SEARCH_API_KEY`. It only allows searching |
| Location | `lat` and `lng`. No Nominatim calls |
| Logic | The endpoint only validates input and calls `search_vets`. Filtering and ordering stay in the database |
| Test providers | Excluded unless `include_test=true` |
| JWT check | Off (`verify_jwt = false` in `supabase/config.jsonc`), because callers have no Supabase login. The function checks the API key itself |

## 2. Request

```
GET https://<project-ref>.supabase.co/functions/v1/search-vets?lat=50.05&lng=19.94
x-api-key: <SEARCH_API_KEY>
```

| Parameter | Meaning |
|---|---|
| `lat`, `lng` | Required |
| `mode` | `standard` (default) or `emergency` |
| `open_at` | Date-time **with** an offset or `Z`. In a URL, `+` is written `%2B` |
| `open_now` | `true`: open at this moment. Not with `open_at` |
| `species`, `specialties`, `languages` | Comma-separated |
| `home_visits` | `yes` or `no` |
| `limit` | 1–10, default 3 |
| `max_radius_km` | 1–200, default 50 |
| `include_test` | `true` to include test providers |

`mode=emergency` cannot be combined with `open_at`, `open_now` or `specialties`. Unknown or repeated parameters are refused.

## 3. Response

`200` with the JSON of iteration 2, section 3.5.

Errors are `{ "error": "<message>" }`:

| Status | When |
|---|---|
| 400 | Invalid input |
| 401 | Missing or wrong `x-api-key` |
| 405 | Not a GET request |
| 500 | `SEARCH_API_KEY` is not set, or the search failed. Details are only in the function logs |

## 4. Code and tests

- `supabase/functions/search-vets/handler.ts`: request handling, covered by `tests/endpoint.test.ts` (`npm test`).
- `supabase/functions/search-vets/index.ts`: connects it to Deno and the database.

## 5. Acceptance checks

- [x] A request with the key returns results.
- [x] A request without the key returns 401.
- [x] An invalid request returns 400 with a clear message.
- [x] Without `include_test=true`, no test providers are returned.
