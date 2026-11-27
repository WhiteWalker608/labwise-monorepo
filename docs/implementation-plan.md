# Labwise Voice-First Prototype — Product & Implementation Plan

**Event:** Build for Bharat (Scaler × Wispr Flow) — Round 2  
**Theme:** Healthcare Access  
**Deadline:** November 30, 11:59 PM IST  
**Target Repository:** `../labwise-monorepo` (fresh public monorepo, new git history)  
**Reference Repositories (for code, design tokens, prompts & patterns):**
- Existing Frontend: `/Users/nitingoel/repos/nitin/labwise/labwise-frontend` (`../labwise-frontend`)
- Existing Backend: `/Users/nitingoel/repos/nitin/labwise/labwise-backend` (`../labwise-backend`)
*(Refer to these sibling repos whenever you need working examples of Gemini extraction/STT/TTS, `pdf-lib` doctor sheet generation, voice recording, file picking, PWA setup, or Labwise's visual design system—adapt only what's needed into fresh commits in `../labwise-monorepo`.)*  
**Companion Wireframe:** [labwise-voice-wireframe.md](./voice-wireframe.md)

---

## 1. Goal
Build **one single, rock-solid voice-first core flow working end-to-end** as a mobile-first PWA inside a fresh monorepo (`labwise-monorepo`) that:
1. Starts cleanly with a single command (`docker-compose up`) and **zero `.env` or API keys**.
2. Automatically runs in **Demo Mode** when no API key is configured, and upgrades automatically to **Live Mode** when `GEMINI_API_KEY` is provided (via `.env` or the UI Settings modal).
3. Demonstrates a complete, warm, vernacular voice experience for Indian patients trying to understand diagnostic lab reports—without typing or filling forms.

---

## 2. Why We Are Building This
- **The Access Gap:** Millions of Indian patients and elderly family members receive dense, multi-page English diagnostic PDFs (Thyrocare, Lal PathLabs, Metropolis) filled with intimidating codes (`HbA1c`, `TSH`, `LDL`, `eGFR`) and reference tables.
- **Why Voice-First:** Typing medical terms into a search bar or filling forms creates friction and anxiety—especially for older adults or non-English-first users. Speaking naturally in **Hinglish, Hindi, or English** (*"Meri sugar aur thyroid report kaisi hai? Kya chinta ki baat hai?"*) is the most natural interface.
- **Why Grounded + Safe:** Generic AI chat often hallucinates or overwhelms users with walls of text. Labwise pairs a **short (<25s), warm vernacular spoken answer** with a **high-contrast synced visual card** (Green/Amber/Red badges) and a **1-Page Doctor Summary PDF**, with strict guardrails (never guesses values, asks for confirmation on noisy audio, always advises consulting a doctor).

---

## 3. What We Are Building (The Single Core Flow)

### Core Flow: Voice-First Lab Report Explainer
1. **Ingest:** Pre-loaded Indian sample lab report (Demo Mode) OR upload a real PDF/image (Live Mode).
2. **Speak:** One large, elderly-friendly **"🎙️ Boliye"** microphone button + quick-tap fallback chips, supporting Hinglish, Hindi, and English.
3. **Respond (Voice + Synced Visual Card + Doctor Summary):**
   - **Spoken Output:** Warm, plain-language vernacular audio (<25s) translating jargon (e.g., `HbA1c` $\rightarrow$ *"pichhle 3 mahine ka average sugar"*).
   - **Synced Biomarker Card:** Highlights only the relevant/out-of-range markers with high-contrast Green / Amber / Red badges, value vs. normal range, and a 1-line takeaway.
   - **1-Page Doctor Summary:** Clean view + downloadable 1-page PDF (`pdf-lib`) listing out-of-range markers and suggested questions for the doctor.
   - **Guardrails:** Mandatory spoken + visible doctor disclaimer; noisy/unclear/unmatched voice triggers confirmation + quick-tap chips—never guesses medical values.

### Automatic Mode Switching Rule
| Condition | Active Mode | Behavior |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` **not set** (`.env` empty & no UI key) | **Demo Mode** | Pre-loaded sample report active immediately; voice Q&A via Web Speech API + keyword/chip matching + browser `speechSynthesis`; real `pdf-lib` Doctor Summary PDF. Custom upload or live-only trigger shows clear **`"API key not set"`** banner (with Settings link). |
| `GEMINI_API_KEY` **set** (via `.env` or UI Settings modal) | **Live Mode** | Full live pipeline: PDF/photo extraction via Gemini $\rightarrow$ Hinglish STT via Gemini $\rightarrow$ Grounded vernacular Q&A via Gemini $\rightarrow$ Hindi/Hinglish TTS via Gemini (with `speechSynthesis` fallback). |

---

## 4. Detailed Specification

### 4.1 Demo Mode (Zero-Key Experience)
- **Single Rich Sample Report:** *Rajesh Sharma (58M) — Comprehensive Sugar, Thyroid & Lipid Panel* (Thyrocare, 18 Nov):
  - 🔴 **High (2):** `HbA1c` `7.4 %` (Normal `< 5.7 %`), `TSH` `6.8 µIU/mL` (Normal `0.4–4.2`)
  - 🟡 **Borderline (3):** `Fasting Glucose` `138 mg/dL` (Normal `70–100`), `Vitamin D` `16 ng/mL` (Normal `30–100`), `LDL Cholesterol` `142 mg/dL` (Normal `< 100`)
  - 🟢 **Normal (2):** `Hemoglobin` `13.8 g/dL` (Normal `13.0–17.0`), `Creatinine` `0.9 mg/dL` (Normal `0.7–1.3`)
- **Quick-Tap Chips (4 pre-wired intents, available in Hinglish / Hindi / English):**
  1. *"Meri sugar aur thyroid report kaisi hai? Kya chinta ki baat hai?"* $\rightarrow$ Highlights `HbA1c`, `Fasting Glucose`, `TSH`.
  2. *"Vitamin D aur cholesterol ke baare mein batao"* $\rightarrow$ Highlights `Vitamin D`, `LDL Cholesterol`.
  3. *"Kya mera hemoglobin aur kidney normal hai?"* $\rightarrow$ Highlights `Hemoglobin`, `Creatinine`.
  4. *"Doctor se kya sawaal poochne chahiye?"* $\rightarrow$ Highlights all Red/Amber markers + 3 crisp doctor questions.
- **Voice Input in Demo Mode:**
  - Tapping **"🎙️ Boliye"** uses browser `SpeechRecognition` (`en-IN` / `hi-IN`).
  - Transcript is matched deterministically on the backend against biomarker aliases & intent keywords (`sugar/hba1c/diabetes`, `thyroid/tsh`, `vitamin d/cholesterol/ldl`, `hemoglobin/kidney/creatinine`, `doctor/sawaal`, `overall/summary`).
  - **Guardrail (Unmatched / Noisy / Empty):** Returns `status: "needs_confirmation"` with a polite prompt asking the user to repeat or tap one of the quick chips—never invents values.
- **Voice Output in Demo Mode:**
  - Browser `window.speechSynthesis` (selecting `hi-IN` / `en-IN` voice when available) with play/pause/replay controls and synced waveform animation. *(We will evaluate voice quality after build and only add pre-bundled audio clips later if needed.)*
- **Custom Upload in Demo Mode:**
  - Tapping **Upload PDF / Photo** when no API key is set displays a clean **`"API key not set"`** banner with a button to open the Settings modal and enter a key.

### 4.2 Live Mode (`GEMINI_API_KEY` Present)
- **Single-Key Architecture:** All 4 AI steps use `GEMINI_API_KEY` (from backend `.env` OR optional `X-Gemini-Api-Key` request header sent by the frontend Settings modal):
  1. **Extraction (`POST /api/reports/extract`):** Accepts PDF/JPG/PNG $\rightarrow$ Gemini returns schema-validated JSON of biomarkers (`id`, `name`, `plainName`, `value`, `unit`, `refRange`, `status: red|amber|green`, `plainMeaning`).
  2. **STT (`POST /api/voice/stt`):** Accepts recorded `webm/mp4/wav` audio $\rightarrow$ Gemini transcribes Hinglish/Hindi/English verbatim, preserving lab terms (`HbA1c`, `TSH`, `LDL`). If audio is silent/too short/empty, returns `needs_confirmation`.
  3. **Vernacular Q&A (`POST /api/voice/ask`):** Prompt strictly grounds Gemini in the active report's extracted biomarkers. Returns structured JSON:
     - `spokenText` (< 60 words / < 25s speaking time, warm tone, jargon translated, ends with brief doctor disclaimer)
     - `jargonNotes` (e.g., `[{ term: "HbA1c", meaning: "pichhle 3 mahine ka average sugar" }]`)
     - `highlightedMarkerIds` (IDs to sync-highlight on the visual card)
     - `suggestedDoctorQuestions` (2–3 concise questions)
  4. **TTS (`POST /api/voice/tts`):** Synthesizes `spokenText` via Gemini TTS (cached in memory); automatically falls back to browser `speechSynthesis` on transient failure/rate-limit.

### 4.3 Backend REST API Contract (`/backend`, Port `8787`)
- `GET /api/config` $\rightarrow$ `{ mode: "demo" | "live", hasServerKey: boolean }`
- `GET /api/sample-report` $\rightarrow$ Full Rajesh Sharma sample report JSON
- `POST /api/reports/extract` $\rightarrow$ Multipart PDF/image upload. Returns `400 { error: "API_KEY_NOT_SET" }` if no key; otherwise extracted report JSON.
- `POST /api/voice/stt` $\rightarrow$ Audio upload. Returns `{ transcript, confidence }` or `{ needsConfirmation: true }`; returns `API_KEY_NOT_SET` if no key.
- `POST /api/voice/ask` $\rightarrow$ `{ report, question, language: "hinglish" | "hindi" | "english" }`. Works in **both** Demo Mode (deterministic grounded matcher) and Live Mode (Gemini grounded Q&A).
- `POST /api/voice/tts` $\rightarrow$ `{ text }`. Streams WAV/audio in Live Mode; returns `API_KEY_NOT_SET` if no key (frontend seamlessly uses `speechSynthesis`).
- `POST /api/doctor-summary` $\rightarrow$ `{ report, language }`. Generates and returns a real **1-Page Doctor Summary PDF** via `pdf-lib` (works identically in Demo & Live Mode).

---

## 5. Architecture, Reuse Map & Docker Setup

### 5.1 Monorepo Directory Structure (`../labwise-monorepo`)
```text
labwise-monorepo/
├── docker-compose.yml          # One-command startup (zero .env required)
├── .env.example                # Optional GEMINI_API_KEY & EXPO_PUBLIC_API_URL
├── README.md                   # Exact `docker-compose up` instructions, Demo vs Live guide
├── backend/
│   ├── Dockerfile              # node:22-alpine (lean, fast build)
│   ├── package.json            # Node 22 + TypeScript + pdf-lib (zero heavy DB needed)
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts            # HTTP server, CORS, routing, zero-key startup
│       ├── demoData.ts         # Rajesh Sharma sample report + 4-intent grounded Q&A
│       ├── gemini.ts           # Extraction + grounded vernacular Q&A (env or header key)
│       ├── stt.ts              # Hinglish STT (adapted from labwise-backend)
│       ├── speech.ts           # Hindi/Hinglish TTS + cache (adapted from labwise-backend)
│       └── doctorPdf.ts        # 1-Page Doctor Summary PDF via pdf-lib
└── frontend/
    ├── Dockerfile              # Multi-stage Expo Web export -> Nginx (serves PWA + proxies /api)
    ├── nginx.conf              # Static PWA serving + `/api/*` reverse proxy to `backend:8787`
    ├── package.json            # Expo Web PWA (adapted from labwise-frontend)
    ├── app.json
    ├── App.tsx                 # Single voice-first screen shell
    └── src/
        ├── theme.ts            # Labwise clinical tokens (#F5F4F8, #624B86, #216C65, etc.)
        ├── api.ts              # Configurable API client (defaults to local Docker backend)
        ├── voice.ts            # Mic recorder + Web Speech STT + speechSynthesis TTS
        └── components/
            ├── HeaderBar.tsx       # Logo, Demo/Live pill, Language toggle, Settings trigger
            ├── ApiKeyBanner.tsx    # Clean "API key not set" banner + Settings modal
            ├── ReportCard.tsx      # Active report strip + Upload PDF/Photo button
            ├── VoiceHero.tsx       # 96px pulsing "Boliye" mic + Quick-Tap Chips + Guardrail UI
            ├── AnswerPanel.tsx     # Audio player, jargon highlights, disclaimer, Synced Biomarkers
            └── DoctorSummaryModal.tsx  # 1-Page Doctor Summary view + PDF download
```

### 5.2 Reuse Map from Existing Repos
- **From [labwise-backend](file:///Users/nitingoel/repos/nitin/labwise/labwise-backend):** Adapt `src/stt.ts`, `src/speech.ts`, `src/gemini.ts` (PDF extraction), `src/pdf/doctorSheet.ts`, and `src/catalog.ts` / `src/clinical.ts` range logic. Drop Firebase auth, SQLite migrations, Ollama, and Cloudflare to keep the prototype lean and single-key.
- **From [labwise-frontend](file:///Users/nitingoel/repos/nitin/labwise/labwise-frontend):** Reuse `src/ui/theme.ts` (exact colors, typography, 48px touch targets), `src/ui/voiceRecorder.ts`, `src/ui/filePicker.ts`, and PWA export setup (`scripts/pwa.mjs`, `app.json`). Drop the 17-screen full app navigation to focus 100% on the single voice-first screen.

### 5.3 Docker & Networking Contract
- **`docker-compose up --build`** from repo root starts:
  - `backend` on `http://localhost:8787` (healthcheck `/api/config`).
  - `frontend` (Expo Web PWA served via Nginx) on `http://localhost:3000`.
- Nginx proxies `/api/*` to `http://backend:8787`, so the frontend talks to the local Dockerized backend by default with zero CORS issues, while still supporting `EXPO_PUBLIC_API_URL` override for optional hosted deployment later.

---

## 6. Step-by-Step Implementation & Git Commit Plan

Execute incrementally in `../labwise-monorepo` so git history is clean, meaningful, and well above 300 lines of original code:

1. **Commit 1 — `chore: initialize monorepo with docker-compose and README`**
   - `git init` in `../labwise-monorepo`, add `.gitignore`, `.env.example`, root `docker-compose.yml`, and initial `README.md` with exact `docker-compose up` instructions.
2. **Commit 2 — `feat(backend): add zero-key server, demo sample report, grounded Q&A, and 1-page doctor PDF`**
   - Build `/backend` with `GET /api/config`, `GET /api/sample-report`, deterministic Demo Mode `POST /api/voice/ask` (with low-confidence/unmatched guardrails), `"API_KEY_NOT_SET"` responses on live-only routes, and `POST /api/doctor-summary` via `pdf-lib`.
   - Verify backend starts with zero env vars and passes curl smoke tests.
3. **Commit 3 — `feat(frontend): build mobile-first Expo Web PWA voice-first UI for Demo Mode`**
   - Scaffold `/frontend` using Labwise's design tokens (`theme.ts`), HeaderBar (Demo/Live pill + Language toggle + Settings modal), ReportCard, 96px pulsing `"Boliye"` VoiceHero + Quick-Tap Chips, AnswerPanel (with `speechSynthesis` playback, jargon callouts, disclaimer, synced Red/Amber/Green Biomarker Cards), `"API key not set"` banner, and DoctorSummaryModal (view + PDF download).
4. **Commit 4 — `chore(docker): containerize frontend and backend and verify zero-secret startup`**
   - Add `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`.
   - Verify `docker-compose up --build` with **no `.env` file** works end-to-end in a browser (Demo Mode Q&A, `speechSynthesis`, synced cards, `"API key not set"` banner on upload, and 1-Page Doctor PDF download).
5. **Commit 5 — `feat(live): wire Gemini PDF extraction, Hinglish STT, vernacular Q&A, and TTS`**
   - Wire `GEMINI_API_KEY` (via `.env` or `X-Gemini-Api-Key` header) for real PDF/photo extraction, Hinglish STT, grounded vernacular Q&A (<25s), and Gemini TTS playback with graceful fallback.
6. **Commit 6 — `docs: finalize README, demo walkthrough, and polish edge cases`**
   - Test both Demo Mode (zero keys) and Live Mode (with key), verify noisy-audio confirmation guardrail, polish mobile responsiveness, and finalize `README.md`.

---

## 7. Verification Checklist (Before Submission)
- [ ] `docker-compose up` succeeds with **no `.env` file** and **no API keys** set.
- [ ] App opens directly into **Demo Mode** with Rajesh Sharma's sample report ready.
- [ ] Tapping Quick-Tap Chips or speaking via **"Boliye"** plays vernacular audio (<25s), highlights synced biomarkers, and displays/speaks the doctor disclaimer.
- [ ] Trying to upload a custom PDF without a key shows the **`"API key not set"`** banner cleanly without crashing.
- [ ] Asking an unmatched or silent/noisy question triggers the confirmation + fallback chip guardrail without guessing values.
- [ ] **1-Page Doctor Summary** opens cleanly and downloads a valid 1-page PDF.
- [ ] Adding `GEMINI_API_KEY` (in `.env` or Settings modal) switches to **Live Mode** and runs real PDF extraction + live voice Q&A + TTS end-to-end.
- [ ] `../labwise-monorepo` has clean, incremental new git commits (>300 lines of original code) and zero committed secrets.
