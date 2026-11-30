# Labwise mobile-first Expo Web PWA

Overview and family records with a floating Ask voice companion. No login, Firebase, or cloud key required for the demo flow. Uses Expo SDK 58 / React 19 and accessible web controls (native `<dialog>`, select, file picker) rather than a native-app navigation stack. Node **22.x** is required.

## Run locally

Start the backend from another terminal:

```sh
cd backend
npm ci
npm run build
npm start
```

From the repository root, start the frontend:

```sh
cd frontend
npm ci
npm run dev
```

Open **http://localhost:5174**. The fictional household opens on Overview automatically, with no `.env` file. Choose Rajesh and tap the floating Ask button for the warm-audio demo. Quick-tap questions work even if browser microphone/speech services are unavailable. `/#voice-demo` retains the isolated original demo for regression testing.

### Production bundle and checks

```sh
npm run typecheck                  # tsc --noEmit
npm test                          # API URL, key, errors, file validation
npm run build                     # typecheck + expo export -p web + PWA injection
npm run preview                   # production bundle at localhost:5174
```

Browser regression tests (ports 5174/8787 must be free):

```sh
npx playwright install chromium
npm run test:e2e
```

If Docker is already using 8787, leave it running and build/test against a separate backend port instead (5174 and 18787 must be free):

```sh
EXPO_PUBLIC_API_URL=http://localhost:18787 npm run build
LABWISE_TEST_API_PORT=18787 npm run test:e2e
EXPO_PUBLIC_API_URL= npm run build  # restore normal API resolution afterward
```

The tests start/stop their own production preview and real backend. Live endpoint tests use mocked API responses, browser API fakes, synthetic microphone input and real WAV playback; they do not spend Gemini quota or verify microphone hardware/subjective voice quality. Screenshots and traces stay in ignored `test-results/`.

### Spoken demo pre-flight (before recording)

With the Docker app already running on port 3000:

```sh
npm run verify:spoken
# or point at another local app URL:
npm run verify:spoken -- http://localhost:3000
```

This drives the real app in Chromium and fakes only the microphone. It reproduces Chrome's `confidence: 0` final-result sentinel, asks all twelve demo questions in Hinglish, Hindi and English, checks the grounded answer, highlighted readings and bundled demo audio, and confirms that unmatched speech still shows the guardrail. It is read-only and needs no API key.

From the repository root, `docker compose up --build` serves the PWA on port 3000 with an `/api` Nginx proxy. No `.env` is required. Set the optional key in Settings or through Compose to enable Gemini.

## API contract and networking

`src/contracts.ts` re-exports backend contracts **as types only**. `pdf-lib` and server code are not shipped to the browser. Keep the monorepo layout when typechecking; there is no need to install backend dependencies to build the frontend.

API URL resolution in `src/api.ts`:

1. Nonempty `process.env.EXPO_PUBLIC_API_URL` overrides the base URL at build time.
2. On localhost/loopback ports **5174, 8081, 19006**, default to **http://localhost:8787**.
3. Otherwise use **`''`** for same-origin `/api` requests (the Nginx Docker proxy).

Never put a Gemini key in an `EXPO_PUBLIC_*` variable. Those variables are bundled publicly.

## Screen behavior

- **Overview and navigation:** four bottom destinations, a horizontally scrollable family strip, latest reviewed report, attention items and server-supplied highlights. Report history/detail, reviewed Trends and doctor PDF access work without a key. Data is visibly labelled fictional.
- **Family selection:** persisted on the backend with a revision; stale writes reload rather than overwriting another selection. Loading/error/empty states never show a prior member's readings. A member with no reports stays empty.
- **Trends:** server-filtered reviewed history, marker/exact-unit selection, neutral relative-scale SVG chart, accessible exact-value/date/range list and links to source reports. Single-point and empty histories are explicit; unverified/qualified/ambiguous/undated rows are excluded. No unit conversion, clinical-change conclusion or prediction. Slow responses cannot leak the prior member's chart.
- **Source viewer:** reading-bearing demo reports offer an explicitly labelled generated specimen PDF, not a real lab original. Preview in an iframe, open in the browser, or download actual PDF bytes. Failed loads have a retry; object URLs are revoked on close/navigation. Processing/failure fixtures honestly have no source.
- **Family profiles:** the + control or Overview profile link opens demo family management. Add/edit name, relationship, date of birth, sex and explanation preferences without a key. Server-derived ages are tied to the disclosed demo date. Inputs are bounded and stale saves rejected; reload is explicit and discards the draft only on request. Deletion requires typing the exact full name and warns that demo reports are removed permanently. Empty households can start again without fixtures being silently restored.
- **Floating Ask:** the 56px round plum launcher stays inside the phone frame above the nav. It opens the existing companion without capturing audio. Only the selected member's reviewed numeric/ranged readings are used. Missing reports are not replaced with Rajesh's fixture; warm bundled speech still matches exact canonical responses. Back returns to the family record and cancels capture/playback.

- **App layout:** phones are edge-to-edge; laptop/tablet viewports (600px+) show a centered 440px app surface with a subtle border/shadow and its own scroll area. Questions and biomarkers stay in one column at every width. The compact header stays visible while scrolling; answer auto-scroll leaves captions below it. Settings/summary dialogs stay phone-width.
- **Header:** automatic Demo Mode / Live AI badge from `/api/config`; Hinglish, हिन्दी, English selection; optional key Settings.
- **Settings:** key stored in this tab’s `sessionStorage`, with memory fallback when storage is denied. Requests send `X-Gemini-Api-Key`, never a query parameter. Saving/removing immediately rechecks effective mode. A configured backend key still enables Live AI after removing the tab key. Key availability is not key validation.
- **Upload:** zero-key attempts show the exact **API key not set** banner. Live PDF/JPG/PNG uploads use multipart field `file`, with a loading state and 10 MiB limit. A successful report becomes active; a localized reset button restores the sample. Errors preserve the previous report. Review extracted values against the original: incomplete metadata/unreadable readings/unsupported reference ranges fail cleanly rather than being guessed.
- **Voice input:** Demo uses `SpeechRecognition`/`webkitSpeechRecognition` (`hi-IN` / `en-IN`). Live uses `MediaRecorder`, normalizes browser WebM/MP4/Ogg to 16 kHz mono PCM WAV, and posts multipart fields `audio` and `language` to STT before sending the transcript/confidence to Q&A. It has a 15-second limit, microphone-track/AudioContext cleanup, and Web Speech recognition fallback if recording is unavailable. Missing, denied, silent, or unrecognized speech offers confirmation and all four chips, without stale marker claims. Leaving the page, changing language, or opening a modal cancels capture/playback; late results are ignored.
- **Voice answer:** Live fetches WAV from `/api/voice/tts` and plays an `HTMLAudioElement`; HTTP/audio/autoplay errors fall back to browser voice. Demo plays exact-response bundled AAC via `answer.audioUrl`, including local mic-confirmation prompts, with no TTS request. A missing/unplayable clip falls back to browser voice; blocked autoplay waits for a Play gesture. `speechSynthesis` prefers `hi-IN` or `en-IN`, auto-plays where allowed, and always provides play/pause/resume/replay. Changing language/report/key cancels pending playback and releases object URLs; late audio cannot play over a newer answer. The waveform indicates playback activity, not measured audio amplitude. A prominent 22px+ caption card auto-scrolls into view (reduced-motion aware), highlights words from audio progress or browser word-boundary events/timer fallback, and keeps the full transcript visible. Audio-progress/timer timing is approximate, not forced alignment; actual boundary events are preferred when available. No fabricated audio duration is displayed. Browser voice speed/availability determines actual duration; backend text targets under 25 seconds. Full text, jargon translations, and the doctor disclaimer remain readable when audio is unavailable.
- **Biomarkers:** initial view shows flagged report readings; each answer shows exactly its referenced marker IDs, including green markers when relevant. Badges, values, units, reference ranges, and meanings come from the active report. Tabular numerals and text labels supplement color. Sample badges are not diagnoses or clinical severity scores.
- **Doctor summary:** active report readings, flagged first, plus three doctor questions. Downloads real PDF bytes from `/api/doctor-summary`; no Gemini call. The clinician PDF and its preview are English. The existing one-page export supports at most 12 rows and built-in-font text; larger reports or unsupported scripts return explicit errors, never a truncated PDF.

## Accessibility, privacy, and PWA

Exact Labwise palette: canvas `#F5F4F8`, paper `#FFFFFF`, plum `#624B86`, teal `#216C65`, amber `#8B5B17`, red `#A63742`. All buttons/selects are at least **48px** high; the mic is **96px**. Keyboard focus rings, reduced-motion support, modal focus containment/restoration, and visible errors are included. Hanken Grotesk and Noto Sans Devanagari fonts and Labwise icons are reused from the reference app; font licenses are included under `public/fonts/`.

`scripts/pwa.mjs` injects the manifest, install metadata, and production-only service-worker registration. It is idempotent, validates icon assets and all 18 audio hashes, and explicitly copies `public/demo-audio/` to `dist/demo-audio/`. The worker caches **only public app-shell assets, including the fixed sample AAC clips**. Media Range requests bypass its cache for correct Nginx byte-range delivery. It does not cache API responses, keys, uploaded reports, or PDF downloads. An offline shell can open, but the backend is still required for report/Q&A/PDF operations; connection failures never display invented readings. Browser recognition may contact the browser vendor’s speech service. In Live Mode, uploads, recorded audio and active report/question data are sent to Gemini, as noted on screen; Gemini TTS audio is cached briefly in backend memory. Microphone/PWA features require localhost or HTTPS.

The scoped `@expo/fingerprint → minimatch@11.0.1` override addresses GHSA-g3hv-75wg-m249 in Expo’s build tooling without downgrading Expo. The export and regression suite are checked with this override.
