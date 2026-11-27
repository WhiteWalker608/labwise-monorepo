# Labwise backend

Lean Node **22.x** HTTP API with TypeScript and `pdf-lib`. No database, cloud SDK, API key, `.env` file, or network service is needed for the demo or doctor PDF.

## Run locally

From this directory with Node 22 active:

```sh
npm ci
npm run typecheck     # tsc --noEmit
npm test
npm run build
npm start
```

The server listens on `HOST=0.0.0.0`, `PORT=8787` by default. Use `Ctrl+C` to stop it. `npm run dev` runs the TypeScript source with automatic reload.

`PORT`, `HOST`, and `GEMINI_API_KEY` are optional process environment variables. This server does not load `.env` files itself; the root Compose configuration injects its optional key.

## Endpoints

| Endpoint | Current behavior |
| --- | --- |
| `GET /api/config` | `{ "mode": "demo", "hasServerKey": false }` without keys. A nonempty server key or `X-Gemini-Api-Key` header makes effective mode `live`; `hasServerKey` reports only the server environment key. |
| `GET /api/sample-report` | Rajesh Sharma, 58M, Thyrocare, 18 Nov, and all seven specified biomarkers. |
| `POST /api/voice/ask` | Deterministic without a key; Gemini-grounded with a key, in `hinglish` (default), `hindi`, or `english`. |
| `POST /api/doctor-summary` | Offline one-page A4 PDF with patient details, all readings (flagged first), three doctor questions, and disclaimer. |
| `POST /api/reports/extract` | Gemini PDF/JPG/PNG transcription into a validated report; unreadable/incomplete reports return 422 `REPORT_NEEDS_REVIEW`. |
| `POST /api/voice/stt` | Gemini transcription: `{ transcript, confidence, needsConfirmation }`; silent/short/uncertain audio confirms without a guessed transcript. |
| `POST /api/voice/tts` | `{ text }` → playable WAV; transient failure allows browser-voice fallback. |

Live-only endpoints still return exactly HTTP 400 `{ "error": "API_KEY_NOT_SET", "message": "API key not set" }` without a key, before parsing an upload. A nonempty header key takes precedence over the server key. Config reports key availability, not verified validity.

All responses include CORS headers, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff`. Preflight permits `Content-Type` and `X-Gemini-Api-Key`. Keys and report content are not logged, echoed, or persisted. This open-CORS prototype has no authentication and should not be exposed as a public clinical service.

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
