# Labwise — Voice-First Lab Report Explainer

A mobile-first PWA prototype helping Indian patients understand lab reports by asking questions in Hinglish, Hindi, or English. The planned core flow pairs a short spoken answer with highlighted biomarkers and a downloadable one-page doctor summary.

> **Current status: Commit 1 — repository scaffold only.** The Compose wiring and documentation are in place. Backend and frontend code arrive in commits 2–3, Dockerfiles and the Nginx proxy in commit 4, and Gemini integration in commit 5. Startup instructions below describe the target setup; they cannot run at this commit because the application directories and Dockerfiles do not exist yet.

## Run with Docker

Prerequisites: Docker with Docker Compose installed and the Docker daemon running. Ports **3000** and **8787** must be available.

Once the application and container milestones are implemented, enter the repository and start the services:

```sh
cd labwise-monorepo
docker-compose up
```

No `.env` file, API key, database, or login is required for Demo Mode. Compose builds missing images on first startup. To explicitly build or rebuild after changes:

```sh
docker-compose up --build
```

- **App:** http://localhost:3000
- **Backend:** http://localhost:8787
- **Backend health/config:** http://localhost:8787/api/config

The frontend will be an Expo Web export served by Nginx on container port 80. Nginx will forward same-origin `/api/*` requests to `http://backend:8787`, avoiding cross-origin setup in the default configuration. Compose waits for the backend's `/api/config` healthcheck before starting the frontend.

Stop with `Ctrl+C`, then remove the containers and network with:

```sh
docker-compose down
```

If your installation exposes Compose as `docker compose`, use that in place of `docker-compose` in all commands above.

## Demo vs Live Mode

These are the planned behaviors, not features implemented in this scaffold.

| | Demo Mode | Live Mode |
| --- | --- | --- |
| Activation | No server or UI API key | `GEMINI_API_KEY` in the environment or a key entered in Settings |
| Report | Pre-loaded Rajesh Sharma sample with seven biomarkers | Upload a real PDF, JPG, or PNG |
| Questions | Browser speech recognition or quick-tap chips; deterministic, report-grounded matching | Gemini Hinglish/Hindi/English transcription and report-grounded Q&A |
| Spoken answers | Browser `speechSynthesis` | Gemini TTS with browser speech fallback |
| Visuals and summary | Highlighted biomarkers and a real one-page doctor PDF | Same flow, grounded in the uploaded report |
| Missing/unclear input | Ask for confirmation and offer chips; never guess values | Low-confidence confirmation and strict report grounding |

Custom uploads or other live-only actions without a key will show **“API key not set”** with a link to Settings. Answers will include a visible and spoken doctor disclaimer. Browser speech support varies; quick-tap chips provide a voice-input fallback. Zero-key Demo Mode does not promise offline browser speech recognition.

### Optional Live Mode configuration

Once Gemini integration is implemented, either enter a key in the app's Settings modal or configure the backend locally:

```sh
cp .env.example .env
# Edit .env and set GEMINI_API_KEY to your own key.
docker-compose up --build
```

Compose reads the optional root `.env` automatically. With an empty or absent key and no UI key, the app uses Demo Mode. The Settings key will be sent to the backend via the `X-Gemini-Api-Key` request header.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Empty | Backend-only key for live extraction, STT, Q&A, and TTS; never passed as a frontend build argument |
| `EXPO_PUBLIC_API_URL` | Empty | Optional frontend API base URL override for hosted deployment; empty uses same-origin `/api` through Nginx |

`EXPO_PUBLIC_API_URL` is a public, build-time setting; rebuild the frontend image after changing it. Never put secrets in public frontend variables. `.env` files are ignored by Git; only the empty `.env.example` template is tracked. Do not commit API keys or patient reports.

## Repository and implementation plan

```text
.
├── .env.example
├── .gitignore
├── docker-compose.yml
├── README.md
└── docs/
    ├── implementation-plan.md
    └── voice-wireframe.md
```

The upcoming `backend/` will use Node 22, TypeScript, and `pdf-lib`; `frontend/` will use Expo Web and Nginx. No application code or container definitions are included in Commit 1.

- [Implementation plan and API contract](docs/implementation-plan.md)
- [Voice-first screen wireframe](docs/voice-wireframe.md)

Labwise provides plain-language information, not a diagnosis. Consult a doctor for medical advice.
