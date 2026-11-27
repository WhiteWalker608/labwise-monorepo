# Labwise voice-first Expo Web PWA — Commit 3

One mobile-first screen. No login, tabs, Firebase, or cloud key required for the sample flow. Uses Expo SDK 58 / React 19 and accessible web controls (native `<dialog>`, select, file picker) rather than a native-app navigation stack. Node **22.x** is required.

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

Open **http://localhost:5174**. Rajesh Sharma’s sample report loads from the backend automatically, with no `.env` file. Quick-tap questions work even if browser microphone/speech services are unavailable.

### Production bundle and checks

```sh
npm run typecheck                  # tsc --noEmit
npm test                          # API URL, key, errors, file validation
npm run build                     # typecheck + expo export -p web + PWA injection
npm run preview                   # production bundle at localhost:5174
```

Browser regression tests (stop existing servers on 5174/8787 first):

```sh
npx playwright install chromium
npm run test:e2e
```

The tests start/stop their own production preview and real backend. Voice-service tests use browser API fakes; they do not verify microphone hardware or subjective voice quality. Screenshots and traces stay in ignored `test-results/`.

Dockerfiles and the Nginx proxy are intentionally deferred to **Commit 4**. Actual Gemini extraction, STT, and TTS remain **Commit 5** work. The root Docker command is not yet runnable at this milestone.

## API contract and networking

`src/contracts.ts` re-exports backend contracts **as types only**. `pdf-lib` and server code are not shipped to the browser. Keep the monorepo layout when typechecking; there is no need to install backend dependencies to build the frontend.

API URL resolution in `src/api.ts`:

1. Nonempty `process.env.EXPO_PUBLIC_API_URL` overrides the base URL at build time.
2. On localhost/loopback ports **5174, 8081, 19006**, default to **http://localhost:8787**.
3. Otherwise use **`''`** for same-origin `/api` requests (the future Nginx Docker proxy).

Never put a Gemini key in an `EXPO_PUBLIC_*` variable. Those variables are bundled publicly.

## Screen behavior

- **Header:** automatic Demo Mode / Live AI badge from `/api/config`; Hinglish, हिन्दी, English selection; optional key Settings.
- **Settings:** key stored in this tab’s `sessionStorage`, with memory fallback when storage is denied. Requests send `X-Gemini-Api-Key`, never a query parameter. Saving/removing immediately rechecks effective mode. A configured backend key still enables Live AI after removing the tab key. Key availability is not key validation.
- **Upload:** zero-key attempts show the exact **API key not set** banner. Keyed PDF/JPG/PNG uploads exercise the current backend stub and show a non-crashing Commit 5 notice, without replacing the sample report. The provisional multipart field is `file`.
- **Voice input:** Demo uses `SpeechRecognition`/`webkitSpeechRecognition` (`hi-IN` / `en-IN`). Live uses `MediaRecorder` with browser-supported WebM/MP4/Ogg, a 15-second recording limit, and microphone-track cleanup. The provisional STT multipart fields are `audio` and `language`; current keyed STT returns `501`. Missing, denied, silent, or unrecognized speech offers confirmation and all four chips, without stale marker claims. Leaving the page, changing language, or opening a modal cancels capture/playback; late results are ignored.
- **Voice answer:** `speechSynthesis` prefers `hi-IN` or `en-IN`, auto-plays where allowed, and always provides play/pause/resume/replay. The waveform indicates playback activity, not measured audio amplitude or word-level timing. No fabricated audio duration is displayed. Browser voice speed/availability determines actual duration; backend text targets under 25 seconds. Full text, jargon translations, and the doctor disclaimer remain readable when audio is unavailable.
- **Biomarkers:** initial view shows flagged report readings; each answer shows exactly its referenced marker IDs, including green markers when relevant. Badges, values, units, reference ranges, and meanings come from the active report. Tabular numerals and text labels supplement color. Sample badges are not diagnoses or clinical severity scores.
- **Doctor summary:** all seven readings, flagged first, plus three doctor questions. Downloads real PDF bytes from `/api/doctor-summary`; no Gemini call. The clinician PDF and its preview are English, consistent with the backend milestone.

## Accessibility, privacy, and PWA

Exact Labwise palette: canvas `#F5F4F8`, paper `#FFFFFF`, plum `#624B86`, teal `#216C65`, amber `#8B5B17`, red `#A63742`. All buttons/selects are at least **48px** high; the mic is **96px**. Keyboard focus rings, reduced-motion support, modal focus containment/restoration, and visible errors are included. Hanken Grotesk and Noto Sans Devanagari fonts and Labwise icons are reused from the reference app; font licenses are included under `public/fonts/`.

`scripts/pwa.mjs` injects the manifest, install metadata, and production-only service-worker registration. It is idempotent and validates icon assets. The worker caches **only public app-shell assets**. It does not cache API responses, keys, uploaded reports, or PDF downloads. An offline shell can open, but the backend is still required for report/Q&A/PDF operations; connection failures never display invented readings. Browser recognition may contact the browser vendor’s speech service, and microphone/PWA features require localhost or HTTPS.

The scoped `@expo/fingerprint → minimatch@11.0.1` override addresses GHSA-g3hv-75wg-m249 in Expo’s build tooling without downgrading Expo. The export and regression suite are checked with this override.
