# Labwise backend

Lean Node **22.13+ (22.x)** HTTP API with TypeScript, built-in SQLite, and `pdf-lib`. No external database service, cloud SDK, API key, `.env` file, or model call is needed for the demo or doctor PDF.

## Run locally

From this directory with Node 22.13 or newer within 22.x active (`nvm install 22 && nvm use 22`, for example). Earlier Node 22 minors require SQLite flags and are not supported by this setup:

```sh
npm ci
npm run typecheck     # tsc --noEmit
npm test
npm run build
npm start
```

The server listens on `HOST=0.0.0.0`, `PORT=8787` by default. Use `Ctrl+C` to stop it. `npm run dev` runs the TypeScript source with automatic reload.

`PORT`, `HOST`, `DATABASE_PATH`, and `GEMINI_API_KEY` are optional process environment variables. This server does not load `.env` files itself; the root Compose configuration injects its optional key and database path.

Host runs default to `data/labwise.db` relative to the working directory. Docker uses `/app/data/labwise.db` in the `household-data` named volume, owned by the non-root `node` user. Ordinary `docker compose down` preserves it; `down -v` deletes it. SQLite/data/upload files are Git-ignored and excluded from build contexts. Node 22 may print its built-in SQLite experimental warning; this is expected.

## Endpoints

| Endpoint | Current behavior |
| --- | --- |
| `GET /api/config` | `{ "mode": "demo", "hasServerKey": false }` without keys. A nonempty server key or `X-Gemini-Api-Key` header makes effective mode `live`; `hasServerKey` reports only the server environment key. |
| `GET /api/sample-report` | Rajesh Sharma, 58M, Thyrocare, 18 Nov, and all seven specified biomarkers. |
| `GET /api/capabilities` | `dataMode: 'demo'` plus local/provider feature availability; missing provider credentials use `API_KEY_NOT_SET`. |
| `GET /api/household` | Fictional household, active member, members, seed version, revision and demo clock. |
| `POST /api/household/active-member` | JSON `{ memberId, revision }`; saves selection, returns the household. Stale revisions return 409 `REVISION_CONFLICT`. |
| `GET /api/members/:memberId` | Profile, including server-derived age at the demo date. |
| `POST /api/members` | Complete `MemberDraft` → updated household, HTTP 201. No key required; at most 12 members. |
| `PATCH /api/members/:memberId` | Complete `MemberDraft` plus member `revision` → updated household; stale edits return 409. |
| `DELETE /api/members/:memberId` | `{ revision }` → updated household; cascades this member's demo reports/readings. |
| `GET /api/members/:memberId/overview` | Member-scoped overview, latest reviewed report, attention items, highlights, and a reviewed-only voice/PDF projection. |
| `GET /api/members/:memberId/trends` | Member-scoped reviewed/date-qualified series, separate exact units, plus excluded-reading count. |
| `GET /api/members/:memberId/reports` | Member-scoped, dated report history; undated examples sort last. |
| `GET /api/members/:memberId/reports/:reportId` | Readings, ranges, verification and explicit demo provenance; mismatched member/report returns 404. |
| `GET /api/members/:memberId/reports/:reportId/source` | Genuine one-page PDF from immutable fictional fixtures, not a lab original. Missing member/report/source returns 404. |
| `POST /api/voice/ask` | Deterministic without a key; Gemini-grounded with a key, in `hinglish` (default), `hindi`, or `english`. |
| `POST /api/doctor-summary` | Offline one-page A4 PDF with patient details, all readings (flagged first), three doctor questions, and disclaimer. |
| `POST /api/reports/extract` | Gemini PDF/JPG/PNG transcription into a validated report; unreadable/incomplete reports return 422 `REPORT_NEEDS_REVIEW`. |
| `POST /api/voice/stt` | Gemini transcription: `{ transcript, confidence, needsConfirmation }`; silent/short/uncertain audio confirms without a guessed transcript. |
| `POST /api/voice/tts` | `{ text }` → playable WAV; transient failure allows browser-voice fallback. |

Live-only endpoints still return exactly HTTP 400 `{ "error": "API_KEY_NOT_SET", "message": "API key not set" }` without a key, before parsing an upload. A nonempty header key takes precedence over the server key. Config reports key availability, not verified validity.

All responses include CORS headers, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff`. Preflight permits `Content-Type` and `X-Gemini-Api-Key`. Keys and provider payloads are not logged, echoed, or persisted. Only the separate demo household/history is durable. This open-CORS prototype has no authentication and should not be exposed as a public clinical service.

### Persistent demo household

`src/householdContracts.ts` is the shared types-only contract for the new family data; the existing `Report`/`Answer` wire formats remain unchanged. The frontend re-exports these types without bundling SQLite/server code.

- Three fictional members: Rajesh (five reports), Sunita (two), Aarav (empty history).
- Seven report fixtures: four reviewed, one awaiting review, one processing-screen example, and one failure-screen example. No worker runs for these examples.
- The disclosed demo date is **2026-11-18**. Ages are derived server-side at that date. Clinical report dates use collection date, otherwise issue date, never the upload timestamp.
- Rajesh's latest history record retains all seven existing sample values. Its `rangeStatus` uses `above/below/within/unknown`, distinct from the existing prototype red/amber badges. Fixture verdicts are curated sample facts, not a new general clinical classifier; full correction/range handling comes with the review feature.
- Review state is separate from transcription confidence. Sunita's pending potassium example is unverified and is not a confirmed critical diagnosis.
- Five reading-bearing demo records have `sourceAvailable: true` and `sourcePage: 1`. Their PDFs are locally generated from immutable seed fixtures, labelled **fictional generated specimen, not lab-issued**. They do not change when current readings or profile names are edited. The source route checks member/report existence before returning bytes (including after deletion). Processing/failure examples have no source; no file is invented for an actual upload. Actual uploads are not saved into this store yet.
- Schema creation and initial seed are transactional. A seed ledger prevents duplicate fixtures, overwriting edits or resurrecting deleted records on restart. A newer schema or missing household fails rather than erasing/reseeding data.
- Profile creation/editing validates dates at the demo clock, readable bounded text, age ≤130, languages/sex values and bounded preference lists. ID/age are assigned/derived by the server. New members start with an empty history; no sample report is attached implicitly. Profile edits/deletes use the member revision; changing membership/preferences increments the household revision. Deletion cascades only that member's data. An empty household remains empty after restart and can add a new member.
- Active-member updates use the household revision. A no-op selection does not increase it; stale writes return 409. Unknown IDs and cross-member report lookups fail instead of falling back to sample data.
- Trends include confirmed/corrected numeric readings in reviewed reports, with valid collection/issue dates and a marker/unit. Qualified values, ambiguous duplicate marker/unit pairs, empty units, unmapped markers, unreviewed reports and unusable numbers are excluded—not coerced to zero. Different units remain separate series; dates/values are not interpolated, units not converted, and no clinical-change verdict is inferred. The chart lists exact values and each source report alongside its relative-scale plot.
- This is **one installation-local shared demo household**, not separate authenticated users. Do not put private patient data in a publicly reachable instance.

```sh
curl -fsS http://localhost:3000/api/household
curl -fsS http://localhost:3000/api/members/m-rajesh/reports
curl -fsS http://localhost:3000/api/members/m-rajesh/reports/rajesh-sharma-demo
curl -fsS http://localhost:3000/api/capabilities
# Use the current revision from /api/household, not a hard-coded stale value:
curl -fsS http://localhost:3000/api/household/active-member \
  -H 'Content-Type: application/json' -d '{"memberId":"m-sunita","revision":1}'
```

Overview and family switching are connected to this store. The floating Ask launcher and Doctor screen use only the selected member's latest reviewed report. The voice projection excludes uncertain/unverified, qualified, duplicate or unknown-range readings; an empty history produces no report, never another person's sample. Rajesh's unchanged values still match the bundled warm recordings. The original standalone voice demo remains at `/#voice-demo`.

Tests use `createApp('', { databasePath: ':memory:' })` (also the factory default) or fresh temporary files. Starting the actual server uses the persistent default. Browser tests explicitly use `DATABASE_PATH=:memory:` so they never alter a developer's records. No database is opened merely by importing the module.

### Report shape

Use the exact object returned by `/api/sample-report` as the active `report`:

```ts
{
  id: string,
  patient: { name: string, age: number, sex: 'male' | 'female' | 'not_specified' },
  labName: string,
  reportDate: string,
  title: string,
  biomarkers: Array<{
    id: string, name: string, plainName: string, value: number,
    unit: string, refRange: string, status: 'red' | 'amber' | 'green',
    plainMeaning: string
  }>
}
```

Stable sample marker IDs: `hba1c`, `tsh`, `fasting-glucose`, `vitamin-d`, `ldl`, `hemoglobin`, `creatinine`. Reference ranges use the units in `unit`. Sample badges reproduce the product fixture; they are not clinical severity classifications, and the backend does not diagnose or calculate treatment thresholds.

### Ask a question

```sh
curl -sS http://localhost:8787/api/voice/ask \
  -H 'Content-Type: application/json' \
  -d '{"question":"Meri sugar aur thyroid report kaisi hai?","language":"hinglish"}'
```

Optional body fields:
- `report`: defaults to the sample only when omitted. Supplied reports are validated, and answers use their values, never substitute sample values.
- `question`: omitted or blank prompts confirmation.
- `language`: `hinglish`, `hindi`, or `english`.
- `confidence`: optional number from 0 to 1; values below 0.6 prompt confirmation.

In Demo Mode, supported intents are sugar/thyroid, vitamin D/cholesterol, hemoglobin/kidney, doctor questions, and overall summary. Latin-script and Devanagari aliases are matched at word boundaries. Empty, explicitly noisy, unmatched, ambiguous cross-group, or treatment/dosage requests receive `status: "needs_confirmation"`, `needsConfirmation: true`, no marker claims, and localized fallback chips. Missing markers for a requested group also prompt confirmation.

Every answer includes `spokenText`, `disclaimer`, `jargonNotes`, `highlightedMarkerIds`, `suggestedDoctorQuestions`, and `quickTapChips`. Demo responses also carry optional `audioUrl` when language and complete spoken text exactly match one of the 18 validated asset-manifest entries. Changed values/units/counts never reuse a stale sample recording. The public AAC files are served by the frontend, not generated at runtime. Successful answers use `status: "ok"`, `needsConfirmation: false`, and an `intent`. Spoken text includes the doctor disclaimer and is capped at **48 words**, targeting less than 25 seconds at 120 words/minute. Browser fallback duration remains voice-dependent; Gemini WAV responses lasting 25 seconds or more are rejected rather than truncated.

### Download the offline PDF

```sh
curl -sS --fail http://localhost:8787/api/doctor-summary \
  -H 'Content-Type: application/json' \
  -d '{"language":"english"}' \
  -o /tmp/labwise-doctor-summary.pdf
```

`report` is optional with the same validation/defaulting rules. The clinician-facing PDF is **English regardless of voice language**, following the reference doctor-sheet pattern; `Content-Language: en` makes this explicit. Built-in PDF fonts need no downloads. Common clinical symbols are normalized (e.g. `µIU/mL` to `uIU/mL`) without changing values.

The one-page prototype supports up to 12 readable biomarker rows. Overlong content returns HTTP 422 `PDF_LAYOUT_LIMIT`; unsupported report scripts return `PDF_UNSUPPORTED_TEXT`. Neither case silently truncates clinical data or produces a blank/partial PDF. Localized Hindi PDF fonts and larger-report layouts are not part of Commit 2.

Non-upload JSON bodies are limited to 256 KiB. Malformed JSON, invalid reports, and unsupported languages return structured client errors; unknown routes return 404.

## Live provider contracts and limits

- Extraction accepts multipart field `file`, or JSON `{ data: "<standard base64>", mimeType: "application/pdf" }`. PDF/JPG/PNG signatures and a **10 MiB decoded limit** are checked. Required metadata and printed numeric reference ranges must be readable; missing age/ranges, qualitative results, and unsupported ranges fail for review rather than getting guessed defaults. The server compares simple printed intervals/comparators: **green within, amber outside**. It does not infer red/critical severity. OCR still needs user review against the original document.
- STT accepts multipart field `audio` (optional `language` is informational), or the same base64 shape, capped at **8 MB**. WAV PCM silence/short duration is checked locally; compressed recordings rely on provider transcription confidence. The frontend normalizes browser audio to 16 kHz mono WAV. WAV recordings over 20 seconds are rejected.
- Q&A treats report/question as data. Gemini returns a short vernacular template with `{{marker-id}}` reading slots. The server inserts exact report names/values/units and appends the localized disclaimer. Unknown IDs, raw numeric claims, malformed/overlong output, or unclear intent prompt confirmation. Prose is still AI-generated, not clinical advice or a guarantee of OCR/semantic accuracy.
- TTS uses Gemini's audio response, wrapping signed little-endian 16-bit mono PCM in RIFF/WAV when necessary. Cache: **10-minute TTL, 24 entries**, credential-hash isolation and in-flight deduplication; no disk persistence. Failed synthesis is not cached. Text is rejected, never truncated, above 48 words/600 characters.
- API keys are sent to Google's fixed HTTPS endpoint via `x-goog-api-key`. Provider bodies/errors are not logged or echoed. Invalid credentials, rate limits, unavailable models and timeouts return sanitized JSON errors; no live error silently substitutes sample data.

Reference-derived model defaults (availability still requires a real-key smoke test):

| Operation | Model / fallback | Process environment override |
| --- | --- | --- |
| Extraction/Q&A | `gemini-flash-lite-latest` → `gemini-3.8-flash` → `gemini-3.5-flash` | `GEMINI_MODEL` first |
| STT | `gemini-3.1-flash-lite` | `STT_MODEL` |
| TTS | `gemini-3.8-flash-lite-tts`, voice `Kore` | `TTS_MODEL`, `TTS_VOICE` |

429/503 get one brief primary retry; missing text models advance through the fallback chain. Overall provider budgets are 120s extraction, 65s Q&A, 52s STT and 42s TTS, below Nginx's 180s read timeout. Optional model variables are backend process settings (not frontend public variables); Compose only passes the key by default.

`npm test` mocks outgoing Gemini fetches while exercising all live routes, retries, WAV conversion/cache, validation and exact zero-key preservation. It does not spend real quota or establish live model availability/voice quality.
