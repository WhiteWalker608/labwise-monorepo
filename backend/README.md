# Labwise backend — Commit 2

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

`PORT`, `HOST`, and `GEMINI_API_KEY` are optional process environment variables. This server does not load `.env` files itself; the root Compose configuration will inject its optional key when Dockerfiles arrive in Commit 4.

## Endpoints

| Endpoint | Current behavior |
| --- | --- |
| `GET /api/config` | `{ "mode": "demo", "hasServerKey": false }` without keys. A nonempty server key or `X-Gemini-Api-Key` header makes effective mode `live`; `hasServerKey` reports only the server environment key. |
| `GET /api/sample-report` | Rajesh Sharma, 58M, Thyrocare, 18 Nov, and all seven specified biomarkers. |
| `POST /api/voice/ask` | Deterministic report-grounded answers in `hinglish` (default), `hindi`, or `english`. |
| `POST /api/doctor-summary` | Offline one-page A4 PDF with patient details, all readings (flagged first), three doctor questions, and disclaimer. |
| `POST /api/reports/extract` | Missing key: HTTP 400 `API_KEY_NOT_SET`. Configured key: HTTP 501 `LIVE_NOT_IMPLEMENTED`. |
| `POST /api/voice/stt` | Same explicit live-only stub. |
| `POST /api/voice/tts` | Same explicit live-only stub; frontend should use browser speech synthesis. |

**Milestone boundary:** the config endpoint reports key availability, not verified key validity or live capability. Until Commit 5, Q&A remains deterministic even with a key; extraction/STT/TTS never call Gemini.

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

Supported intents are sugar/thyroid, vitamin D/cholesterol, hemoglobin/kidney, doctor questions, and overall summary. Latin-script and Devanagari aliases are matched at word boundaries. Empty, explicitly noisy, unmatched, ambiguous cross-group, or treatment/dosage requests receive `status: "needs_confirmation"`, `needsConfirmation: true`, no marker claims, and localized fallback chips. Missing markers for a requested group also prompt confirmation.

Every answer includes `spokenText`, `disclaimer`, `jargonNotes`, `highlightedMarkerIds`, `suggestedDoctorQuestions`, and `quickTapChips`. Successful answers use `status: "ok"`, `needsConfirmation: false`, and an `intent`. Spoken text includes the doctor disclaimer and is capped at **48 words**, targeting less than 25 seconds at 120 words/minute. Actual playback duration depends on the frontend voice and playback rate; this milestone does not generate audio.

### Download the offline PDF

```sh
curl -sS --fail http://localhost:8787/api/doctor-summary \
  -H 'Content-Type: application/json' \
  -d '{"language":"english"}' \
  -o /tmp/labwise-doctor-summary.pdf
```

`report` is optional with the same validation/defaulting rules. The clinician-facing PDF is **English regardless of voice language**, following the reference doctor-sheet pattern; `Content-Language: en` makes this explicit. Built-in PDF fonts need no downloads. Common clinical symbols are normalized (e.g. `µIU/mL` to `uIU/mL`) without changing values.

The one-page prototype supports up to 12 readable biomarker rows. Overlong content returns HTTP 422 `PDF_LAYOUT_LIMIT`; unsupported report scripts return `PDF_UNSUPPORTED_TEXT`. Neither case silently truncates clinical data or produces a blank/partial PDF. Localized Hindi PDF fonts and larger-report layouts are not part of Commit 2.

JSON bodies are limited to 256 KiB. Malformed JSON, invalid reports, and unsupported languages return structured client errors; unknown routes return 404.
