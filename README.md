# Labwise — Ask your lab report, in your own words

A mobile-first **Expo Web PWA** for understanding lab reports in **Hinglish, हिन्दी, or English**. Overview opens your demo household; the floating **Ask** button pairs a short spoken answer with the relevant biomarker cards and a real **1-Page Doctor Summary PDF**. No login or API key is required.

**Family features are being added in small, tested steps.** Overview, family switching, report history/details, doctor-summary access and the floating Ask button now use the persistent fictional household. Demo profiles can be created, edited and explicitly deleted with their own preferences. The five reading-bearing demo reports also include immutable, clearly labelled source PDFs with preview/download. Trends plot only eligible reviewed readings, keep units separate, and link back to their report sources. Review editing and richer consultation flows remain subsequent checkpoints. See [the feature plan](docs/feature-plan.md).

**Judging shortcut:** start Docker → open [localhost:3000](http://localhost:3000) → choose Rajesh → tap **Ask** → choose English → tap the sugar/thyroid question → inspect the highlighted readings → download the doctor PDF. **Everything in this demo works without a Gemini key.** Microphone and spoken playback depend on browser support; the chips and full text remain available.

**Recording a demo video?** [docs/demo-video-script.md](docs/demo-video-script.md) has a short run sheet and prompts. Before recording, run `npm --prefix frontend run verify:spoken` against the running stack; it reproduces Chrome's `confidence: 0` speech quirk and checks all twelve spoken demo questions plus the guardrail.

## 1. Start with one command — no `.env` required

From the repository root:

```sh
docker compose up --build
```

If your installation uses the hyphenated executable instead:

```sh
docker-compose up --build
```

**Prerequisites:** a running Docker daemon (Docker Desktop, OrbStack, or Docker Engine), modern Compose with build-context support (**Compose 2.17+**, not legacy Python Compose v1), and free ports **3000** and **8787**. The first build downloads images and npm dependencies; no host Node installation or separate `npm install` is needed.

| Open | Purpose |
| --- | --- |
| **http://localhost:3000** | The app — start here |
| http://localhost:3000/api/config | Same-origin proxy check: `{"mode":"demo","hasServerKey":false}` without keys |
| http://localhost:8787/api/config | Direct backend health/config |

Compose waits for the backend healthcheck before starting Nginx. **Do not copy `.env.example` for Demo Mode.** On a fresh checkout with no exported `GEMINI_API_KEY` and no key saved in the browser tab, Demo Mode is automatic.

Stop with `Ctrl+C`, then remove this stack's containers and network:

```sh
docker compose down
```

For detached operation, use `docker compose up --build -d`; stop with the same `down` command. You can use `docker-compose` in place of `docker compose` throughout.

The automatically seeded demo household is stored in the **`household-data` named volume** (Compose prefixes it with the project name). Ordinary `down` and subsequent `up` preserve it. Do **not** use `down -v` as routine cleanup: it deletes this persistent state. No separate database server or seed command is needed.

## 2. Demo Mode — a two-minute walkthrough

1. **Open Overview.** The **Demo Mode** badge appears automatically. Choose **Rajesh** in the family strip, then the floating **Ask** button above the bottom navigation. His report is **58M · Thyrocare · 18 Nov 2026**. Opening Ask does not start the microphone. Choose **English**, **Hinglish**, or **हिन्दी** in the header. Sunita has separate records; Aarav demonstrates an honest empty history.
2. **Tap the first question:** “How are my sugar and thyroid results? Should I be concerned?” A short, report-grounded answer plays using bundled Gemini-generated audio—no runtime key needed. The screen scrolls to a large **Live captions** card with progressive word highlighting. The cards highlight **HbA1c, fasting glucose, and TSH**. Read the jargon translations and the visible doctor disclaimer. Use **Play / Pause / Replay** if audio is available.
3. **Try the other chips.** Vitamin D/cholesterol highlights those two readings; hemoglobin/kidney highlights the two green readings; doctor questions highlight flagged readings and suggest three questions. The overall-summary control gives a brief report overview.
4. **Try “Boliye” (optional).** Allow microphone access and ask in your own words. Demo recognition uses your browser's speech service. If the mic is unavailable, silent, or the question is unclear/unmatched, the app asks for confirmation and offers the chips instead of guessing readings.
5. **Download the PDF.** Open **View / Download 1-Page Doctor PDF**, inspect the report summary, then choose **Download 1-Page Doctor PDF**. This is a real one-page A4 PDF generated locally with `pdf-lib`, not a screenshot or an AI-generated document.
6. **Check the no-key edge case.** Tap **+ Upload PDF / Photo Report** in Ask, or **+ Add report** on Overview. The clean **“API key not set”** banner offers Settings; the sample flow keeps working.

### Explore the demo household

- Switch between **Rajesh**, **Sunita**, and **Aarav**; each has separate records, including an honest empty state.
- Open **Manage family (+)** or the profile link on Overview to add/edit fictional members, birth dates, conditions, diet and explanation-language preferences. No account or key is needed.
- Saved changes survive Docker restarts. Deleting a profile requires typing its full name and also deletes its demo reports; it is not silently re-seeded. Stale edits are rejected rather than overwriting a newer version.
- Open **Trends** for Rajesh to compare three dated readings per marker (e.g. HbA1c **8.0 → 7.7 → 7.4%**). Sunita shows single-point history and excludes the unverified potassium example; Aarav stays empty. Chart lines do not diagnose or predict anything.
- Use fictional details only: this is one shared local workspace with no authentication, not private patient hosting.

### Included sample readings

| Biomarker | Value | Reference range | Sample badge |
| --- | --- | --- | --- |
| HbA1c | 7.4 % | < 5.7 % | Red |
| TSH | 6.8 µIU/mL | 0.4–4.2 µIU/mL | Red |
| Fasting Glucose | 138 mg/dL | 70–100 mg/dL | Amber |
| Vitamin D | 16 ng/mL | 30–100 ng/mL | Amber |
| LDL Cholesterol | 142 mg/dL | < 100 mg/dL | Amber |
| Hemoglobin | 13.8 g/dL | 13.0–17.0 g/dL | Green |
| Creatinine | 0.9 mg/dL | 0.7–1.3 mg/dL | Green |

### Warm demo voice and readable captions

All **18 canonical responses** (four intents, overall, and confirmation in three languages) ship as compact AAC/M4A clips: **1.70 MB total**, **8.68–23.46 seconds** each. They are matched by exact spoken text and language, so changed report readings never play the sample's values. Missing/unplayable clips fall back to browser speech; blocked autoplay offers a Play button.

Captions use high-contrast **22px+ text**, respect reduced motion when scrolling, and retain the full transcript after speech ends. HTML audio highlighting follows `currentTime/duration` with approximate word pacing, **not forced word alignment**. Browser fallback uses real word-boundary events when available, otherwise an estimated clock; pause, replay and language changes reset/freeze highlighting appropriately.

Audio generation is a one-off developer task, never a build/startup step. See [scripts/README.md](scripts/README.md) for the resumable, rate-limited process and credential boundaries.

**Zero-key means no paid AI dependency, not a fully offline website.** The local backend must remain running. Browser recognition may require internet and send audio to the browser vendor; voice availability varies. Quick-tap answers, report cards, and the PDF do not call Gemini.

## 3. Live Mode — bring your own Gemini key

Live Mode adds **PDF/photo extraction → recorded-speech transcription → grounded vernacular Q&A → Gemini voice playback**. It sends uploads, recorded speech, and the active report/question to Google Gemini. Use a synthetic or appropriately consented report, and check extracted values against the original.

### Option A: Settings — no restart or `.env`

1. Open **⚙ Settings**, enter your Gemini API key, then select **Save & check mode**.
2. The badge changes to **Live AI**. The key stays in this tab's `sessionStorage` (memory-only if storage is denied) and is sent only in the `X-Gemini-Api-Key` header. It is not placed in URLs or the frontend bundle.
3. Upload a **PDF, JPG, or PNG up to 10 MiB**. Wait for “Reading report…”; a successful extraction replaces the active report. A reset control restores the sample.
4. Tap **Boliye**, speak, then tap again to finish (recording stops automatically after 15 seconds). Audio is normalized to WAV for Gemini STT; missing MediaRecorder support falls back to browser recognition. You can also use the chips.
5. The answer uses the active report's readings. Gemini audio plays with the same controls; errors/rate limits fall back to browser `speechSynthesis`. The doctor PDF remains local and requires no AI call.

**The badge detects key presence, not key validity or model access.** Invalid keys, exhausted quota, unavailable models, and unreadable reports produce explicit errors. Extraction can take up to about two minutes; the previous report remains active on failure.

### Option B: Backend key through an optional `.env`

If you do not already have a root `.env`:

```sh
cp .env.example .env
```

Edit `.env` locally and set **`GEMINI_API_KEY`** to your own key. Leave **`EXPO_PUBLIC_API_URL` empty** for the default Docker proxy. Then run:

```sh
docker compose up --build -d
```

Compose injects the key into the backend only. A tab key takes precedence over a server key. To return to Demo Mode, remove the tab key in Settings **and** clear any server/shell `GEMINI_API_KEY`, rerun Compose to update the container environment, and reload the app.

`.env` files are Git-ignored; only the empty `.env.example` template is tracked. **Never commit a real key or patient report.** `EXPO_PUBLIC_API_URL` is an optional public, build-time API URL override, never a place for secrets. Rebuild after changing it. When running the backend directly outside Docker, supply process environment variables; it does not load `.env` itself.

## 4. Architecture

```text
Browser: Expo Web PWA — Overview, family records, floating voice companion
  ├─ session-only optional key; speech recognition / MediaRecorder
  ├─ bundled demo AAC / live Gemini WAV / browser speech fallback + captions
  └─ http://localhost:3000/api/*
       ↓
Nginx :3000 — static Expo export, PWA assets, SPA fallback
       ↓ same-origin /api proxy (15 MiB request limit)
Node 22 + TypeScript :8787
  ├─ No key → deterministic report-grounded Q&A + sample report
  ├─ Key → Gemini extraction, STT, grounded Q&A, cached TTS (optional; not needed for judging)
  ├─ Built-in SQLite → fictional household + report history in a named volume
  └─ pdf-lib → offline one-page doctor PDF (both modes)
```

- `backend/src/`: lean HTTP server, shared contracts, demo matcher, optional Gemini pipeline, PDF generation, and installation-local SQLite. SQLite is built into Node 22; no database service or Google SDK dependency.
- `frontend/`: a centered mobile app with Overview, family switching, report history/details, doctor summary and a floating Ask launcher; the companion retains the accessible 96px mic, warm audio and captions.
- `docker-compose.yml`: both services, ports, backend healthcheck, persistent household volume, and optional key wiring. Frontend typechecking reads the backend contract through a source-only named build context; server code/keys are not bundled into the app.
- API URL selection: `EXPO_PUBLIC_API_URL` if set; otherwise `http://localhost:8787` on localhost dev ports 5174/8081/19006; otherwise same-origin `/api`.
- Design and plan: [implementation-plan.md](docs/implementation-plan.md) · [voice-wireframe.md](docs/voice-wireframe.md).

## 5. REST API at a glance

Use `http://localhost:3000` to exercise the Nginx proxy, or `http://localhost:8787` for the backend directly. Languages are `hinglish` (default), `hindi`, and `english`.

| Method and path | Request / result |
| --- | --- |
| `GET /api/config` | `{ mode: 'demo' \| 'live', hasServerKey: boolean }`; respects the optional key header |
| `GET /api/sample-report` | Full Rajesh Sharma report with seven biomarkers (unchanged voice-demo contract) |
| `GET /api/capabilities` | Which local features work and which provider actions report `API_KEY_NOT_SET` |
| `GET /api/household` | Fictional family, active member, revision and explicit demo date |
| `POST /api/household/active-member` | `{ memberId, revision }` → saved household; stale revision returns 409 |
| `GET /api/members/:memberId` | Member profile, with server-derived age at the demo date |
| `POST /api/members` | Validated fictional profile → updated household; maximum 12 members |
| `PATCH /api/members/:memberId` | Complete profile fields plus member `revision`; stale writes return 409 |
| `DELETE /api/members/:memberId` | `{ revision }`; removes this demo member and their records, selects a remaining member if needed |
| `GET /api/members/:memberId/overview` | Latest reviewed report, attention items, selected-member highlights and safe voice/PDF projection |
| `GET /api/members/:memberId/trends` | Reviewed, dated numeric series, grouped by marker and exact unit; no conversion or guessed points |
| `GET /api/members/:memberId/reports` | This member's report history, including labelled review/processing/failure examples |
| `GET /api/members/:memberId/reports/:reportId` | Demo readings and verification states; wrong member/report pairs return 404 |
| `GET /api/members/:memberId/reports/:reportId/source` | One-page fictional source PDF, locally generated from immutable fixtures; unavailable examples return 404 |
| `POST /api/voice/ask` | JSON `{ report, question, language, confidence? }` → spoken text, optional demo `audioUrl`, disclaimer, jargon notes, marker IDs, doctor questions, confirmation flag, and chips; works in both modes |
| `POST /api/reports/extract` | Live only: multipart `file`, or JSON `{ data: '<base64>', mimeType }` → validated active report |
| `POST /api/voice/stt` | Live only: multipart `audio`, or the same base64 shape → `{ transcript, confidence, needsConfirmation }`; 8 MB audio limit |
| `POST /api/voice/tts` | Live only: JSON `{ text }` → playable WAV |
| `POST /api/doctor-summary` | JSON `{ report, language }` → real one-page PDF; works in both modes |

`report` defaults to the sample **only when omitted** in ask/PDF requests. A supplied invalid report never silently becomes the sample. Live-only routes without a key return exactly **HTTP 400**:

```json
{"error":"API_KEY_NOT_SET","message":"API key not set"}
```

Quick zero-key checks while Docker is running:

```sh
curl -fsS http://localhost:3000/api/config
curl -fsS http://localhost:3000/api/sample-report
curl -fsS http://localhost:3000/api/voice/ask \
  -H 'Content-Type: application/json' \
  -d '{"question":"Meri sugar aur thyroid report kaisi hai?","language":"hinglish"}'
curl -sS -i -X POST http://localhost:3000/api/reports/extract
curl -fsS http://localhost:3000/api/doctor-summary \
  -H 'Content-Type: application/json' -d '{"language":"english"}' \
  -o /tmp/labwise-doctor-summary.pdf
```

## 6. Safety, privacy, and honest limits

- **Information, not diagnosis.** Answers include a spoken and visible doctor disclaimer. Treatment/dosage requests are guarded; the app does not prescribe medicines. Discuss results with a clinician.
- **No fabricated fallback readings.** Empty/noisy/low-confidence or unmatched questions prompt confirmation. Live numeric reading slots are filled server-side from the active report; unknown IDs, raw numeric claims, and malformed/overlong answers are rejected. OCR and generated prose can still be wrong: compare with the original report.
- **Badges are not triage.** Sample colors reproduce the supplied fixture, not clinical severity. Live extraction compares simple printed reference intervals: green within, amber outside. It does not infer critical/red severity or replace clinical assessment.
- **Extraction is deliberately conservative.** Unreadable or missing required metadata (including age), qualitative results, or unsupported/missing reference ranges require review; the app does not invent age, values, or typical ranges.
- **Short speech, not truncated advice.** Text is capped at 48 words. Gemini WAV audio of 25 seconds or longer is rejected, with browser fallback. Browser voice duration remains device-dependent. Full text is always available.
- **PDF limits are explicit.** The offline clinician PDF is English, supports at most 12 readable rows, and uses built-in fonts. Larger/overlong reports or unsupported scripts return a clear error rather than silently dropping clinical data.
- **Explicit demo persistence.** SQLite stores three fictional family profiles and seven sample reports; it seeds once and does not overwrite edits or restore deleted records on restart. Ages use the disclosed demo date **2026-11-18**. Processing/failure fixtures are labelled examples, not running extraction jobs. Five reading-bearing reports have generated, immutable **demo source PDFs**, explicitly not lab-issued originals or extracted uploads. Processing/failure examples do not claim a source. The current live upload/voice flow still handles user reports in memory, separately from the household store.
- **No private PWA caching.** API responses are `no-store`. PWA caching covers public app assets **including the fixed demo clips**—not household API responses, keys, live/user audio, or PDFs. Gemini TTS has a key-isolated backend memory cache (10-minute TTL, up to 24 entries). Keys and provider payloads are not logged or saved to SQLite.
- **One shared local demo workspace.** There is no authentication; anyone accessing this installation can read its demo household and change its active member. Member scoping prevents accidental cross-member report selection, not access by different users. Open CORS and exposed ports make this unsuitable for public clinical deployment. Microphone/PWA features need localhost or HTTPS. The active family member survives refresh. Ask never substitutes Rajesh's values for another member. `/#voice-demo` keeps the original standalone Rajesh demonstration available for regression checks.

## 7. Verification and troubleshooting

**Verified at the current feature checkpoint:** 75 backend tests, 10 frontend unit tests, 48 browser tests, both typechecks and a production Expo/PWA export. Docker startup was verified without `.env` or API keys; the actual port-3000 UI served Overview, family switching, report/source viewing, trends, doctor PDF download and warm Ask audio/captions. Container recreation also preserved the household selection without duplicating seeds. The newer schema, revision conflicts, stale member responses and honest empty states have explicit regression tests.

For a repeatable **read-only** acceptance probe after startup (requires the backend's local dependencies and supported Node version):

```sh
node scripts/verify-demo.mjs
```

It checks the PWA/API proxy, scoped family records, all available demo source PDFs, warm audio, guardrails, missing-key responses and a parseable one-page doctor PDF. It does not mutate the household or use a key. See [scripts/README.md](scripts/README.md). The broader remaining work is recorded in [docs/feature-plan.md](docs/feature-plan.md); this is not yet full feature parity with the older apps.

**Gemini TTS was exercised with a real key at asset-generation time** to create all 18 clips. Runtime verification remains zero-key. Live extraction/STT/Q&A tests still mock provider responses; real-report accuracy and subjective Hindi/Hinglish voice quality have not been human-reviewed. Browser tests exercise actual AAC/WAV playback, progressive captions, synthetic microphone input, and speech fallback. Ordinary tests/builds require no real patient data or API quota.

For local development/tests, use Node **22.13+ within 22.x** for flagless built-in SQLite (Docker's `node:22-alpine` supplies this automatically); see [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md) for exact commands, model defaults, and API details.

| If you see… | Try… |
| --- | --- |
| Docker daemon/connection error | Start Docker Desktop or OrbStack and check `docker info` |
| Port already in use | Stop the process using 3000 or 8787; don't start a second copy of the stack |
| App not ready | Check `docker compose ps` and `docker compose logs --tail=80 backend frontend` |
| Unexpected Live AI badge | Remove the tab key in Settings; clear any server/shell key and recreate the backend, or use a fresh private window if only a tab key was set |
| No microphone/audio | Use localhost/HTTPS, allow permission, tap Play, or use chips and the visible transcript; Indian-language voices vary by browser |
| “API key not set” on upload | Expected in Demo Mode; enter a key in Settings only if you want Live Mode |
| Live AI failure | Check your key, quota, and model access; retry later. Browser voice handles TTS failures; extraction never replaces your report with guessed data |
| PDF layout/font error | Use the sample for the one-page demo; the prototype does not silently truncate larger or unsupported-script reports |
| SQLite experimental warning | Expected from Node 22's built-in SQLite module; it does not require a key or separate service |
| Database startup failure | Check directory ownership and available disk space; don't erase the volume to hide the error or downgrade a newer schema |
