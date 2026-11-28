# Labwise — zero-key hackathon feature plan

## Product direction

Expand this monorepo into the fuller family-report product represented by the sibling
Labwise repositories, while retaining this app's mobile shell, deterministic demo,
bundled warm speech, live captions, and Docker setup. Use their source and contracts as
references; do not make the finished app depend on either sibling directory.

The operator clarified that **no API keys will be available, including Gemini**.
Screens must therefore be demonstrable using explicitly fictional records and
key-free functionality. Existing optional live integrations are not the judging path.
Sign-in, Firebase setup, and account authentication screens are out of scope.

## Non-negotiable judging contract

1. From this repository, `docker compose up --build` (or
   `docker-compose up --build`) starts the whole app with one command.
2. Opening **http://localhost:3000** shows the actual app and its main screen,
   not Nginx's default page, a login wall, or a missing-configuration screen.
3. No `.env` file, API key, cloud account, sibling checkout, or manual seed command
   is necessary. Non-secret demo data is seeded automatically.
4. Keep `.env.example` with blank/documented optional values; never commit a real
   key, `.env`, personal report, database, or upload directory.
5. Missing credentials must not prevent startup or ordinary navigation. A
   key-dependent action reports **"key not set"** clearly. Keep the existing
   `API_KEY_NOT_SET` response contract compatible; its message is "API key not set".
6. The backend and frontend must remain buildable independently within the monorepo,
   with all required contracts, static assets, and runtime data paths accounted for.

## Demo behavior and boundaries

- Use clearly labelled fictional family members, longitudinal lab reports, source
  pages, review states, and alert examples. Never mix them silently with real uploads.
- Family/profile editing, report browsing, reviewing seeded readings, deterministic
  range handling, eligible trends, consultation preparation, and PDF generation can
  work without any model or API key.
- The existing 18 public AAC clips continue to work without runtime credentials.
  Only use a clip when its language and text match exactly. Never play a sample
  recording as if it described changed readings or another family member's report.
- No additional generation/provider calls or reading sibling `.env` files is part
  of this feature work. Tests use mocked provider responses, not real credentials.
- Actual AI extraction, provider STT, live generated answers, and provider TTS must
  remain unavailable without the corresponding key. Offer the labelled demo path
  separately; do not claim a user-uploaded PDF/photo has been extracted.
- Preserve Demo Mode Q&A, quick-tap questions, readable captions, disclaimers, and
  bundled playback. Browser microphone recognition remains optional and may use the
  browser vendor's speech service; it is not required to complete the demo.
- Do not port the old extraction worker's canned-result fallback for real uploads.
  Missing keys, unreadable reports, and provider failures must remain honest errors.
- Show provenance, verification state, and lab-supplied ranges. The backend owns
  deterministic verdicts and trend eligibility; the UI must not invent them.
- Critical-alert examples must be labelled as demo/provisional rules, not presented
  as a clinically validated diagnostic system.

## Confirmed interaction

- Reuse the older frontend's floating **Ask** button (`CompanionLauncher`, accessible
  name **Ask Labwise**) above the bottom navigation, anchored inside the app surface
  rather than to the laptop viewport. Respect safe areas and avoid covering content.
- The button opens the improved voice companion with demo Q&A, bundled warm audio,
  and captions. It is a launcher only: opening it must not start microphone capture.

## Product defaults

- Main destination: **Overview**, with **Reports**, **Trends**, and **Doctor** in
  bottom navigation; the floating **Ask** button is the companion entry point.
- One local demo household/workspace, with SQLite and uploaded originals persisted
  in Docker-managed storage. No sign-in; anyone accessing this installation shares
  its workspace. This is not secure public multi-user health-record hosting.
- Use fictional fixtures only. Importing existing personal records, production
  deployment changes, and archiving/deleting old repositories require separate approval.
- Match the older screens' useful flows while retaining the current centered desktop
  app surface, edge-to-edge phone layout, accessibility, and clinical design tokens.

## Build order and commit titles

Every milestone must leave a runnable, tested app. Split an oversized milestone into
smaller coherent commits if necessary. Commit messages describe the new capability;
do not use "migration", "port old repo", or repository-retirement wording.

| Step | Scope | Suggested commit message |
| --- | --- | --- |
| 0 | Checkpoint the already-tested mobile/desktop layout fix separately | `fix(ui): center the mobile app shell and keep navigation visible` |
| 1 | Shared domain contracts, persistent demo workspace, fictional seed data, consistent capability errors | `feat(data): add a persistent demo household and sample report history` |
| 2 | App navigation, Overview, active-family-member selection, floating Ask launcher | `feat(home): add family overview and bottom navigation` |
| 3 | Member setup, profiles, editing and family management | `feat(family): add member profiles and household management` |
| 4 | Report list, report details and original-source viewer using public demo documents | `feat(reports): add report history and source document viewing` |
| 5 | PDF/photo selection, file management, processing states and retry; actual extraction gated on keys | `feat(reports): add upload preparation and processing status` |
| 6 | Confirm/correct/unverify seeded readings, revision conflicts, backend range rules | `feat(review): add reading verification and correction workflows` |
| 7 | Eligible longitudinal series, marker selection, baseline/empty/incomparable states | `feat(trends): add verified biomarker history and comparisons` |
| 8 | Consultation preparation and paginated doctor sheets, preserving quick one-page summary | `feat(doctor): add consultation prep and detailed doctor PDFs` |
| 9 | Provisional critical-alert examples, source links, acknowledgement | `feat(alerts): add critical-reading review and acknowledgement` |
| 10 | Household settings, supported language preferences, install help, explicit reset/deletion controls | `feat(settings): add household preferences and installation guidance` |
| 11 | Grounded deterministic companion using the selected member's reviewed demo records; safe audio matching | `feat(companion): connect voice guidance to reviewed family reports` |
| 12 | Coverage checklist, complete judge walkthrough and clean zero-key Docker acceptance | `test(demo): verify the complete zero-key family report experience` |

### Progress

- Step 0 complete: `6a71f85` — centered app surface, sticky header, responsive layout checks.
- Step 1 complete: `45a6b93` — shared household types, SQLite demo data/history, revision-conditional
  active selection, capability errors, durable Docker volume and typed frontend API methods.
  Verified: 59 backend tests, 10 frontend unit tests, 33 browser tests, both typechecks,
  web/PWA export and zero-key Docker container recreation preserving selection without
  duplicate seeds. The existing voice screen stays unchanged until the next screen milestone.
- Step 2 implemented: `083268b` — Overview, persistent family selection, bottom navigation, the original
  round floating Ask launcher, read-only report history/detail and doctor-summary access.
  The companion is now safely scoped to the selected member's reviewed report; empty
  history never becomes Rajesh's sample. Legacy voice regressions use `/#voice-demo`.
  Verified: 62 backend tests, 10 frontend unit tests, 40 browser tests and production export.
- Step 3 complete: `76b5ce3` — create/edit/delete fictional family profiles, derived ages and preferences,
  12-member bound, optimistic revisions, typed-name deletion confirmation and persistent
  empty-household recovery. Verified: 68 backend tests, 10 frontend unit tests, 42 browser tests.
- Step 4 complete: `1c21913` — existing report history/detail now opens immutable, explicitly fictional
  source PDFs, with preview, full-browser view and download. Sources stay unchanged after
  edits; mismatched/deleted records and processing/failure examples cannot expose a source.
  Verified: 71 backend tests, 10 frontend unit tests, 44 browser tests and production export.
- Step 7 implemented: `fe852a1` — against already-reviewed seed history (independent of steps 5/6):
  exact-unit series, valid clinical dates, eligible verified numeric rows only, neutral chart,
  exact-value list and source links. Single-point, empty, incomparable-unit, excluded and
  network/error states are explicit. A profile-language save also updates the header immediately.
  Verified: 75 backend tests, 10 frontend unit tests, 48 browser tests and production export.
- Steps 5/6 (saved upload workflow and review edits), richer consultation preparation,
  critical-alert acknowledgement and broader settings remain. Actual extraction is still
  key-gated; no saved upload or review-editing capability is claimed.

### Current integration acceptance

- Main Docker stack rebuilt with zero `.env`, zero configured API keys and same-origin
  port-3000 proxy; backend healthy, Node 22.23.5, non-root UID/GID 1000, owned/readable/writable
  SQLite file in the named volume. Backend engine now requires flagless SQLite support
  (Node 22.13+ within 22.x); the lockfile and local-development instructions agree.
- `scripts/verify-demo.mjs` is a reusable read-only probe: 3 members, 7 report records,
  5 valid one-page fictional source PDFs, reviewed trends, all three languages' warm AAC
  playback assets/byte ranges, Q&A guardrails, exact missing-key errors and doctor PDF.
- Real Chromium UI against port 3000 passed all four destinations, member isolation,
  source preview, doctor download, actual warm audio/caption progress, and empty history.
  No browser page errors, external HTTP requests, key headers or runtime provider speech
  calls. The test restored the initial selected member and did not create/delete records.
- Earlier isolated container teardown/recreation proved persistence and no reseeding.
  Isolated containers/network are stopped; its test volume was deliberately not deleted.
  The refreshed main stack is left running for the operator, not torn down as test cleanup.
- No new provider-generation calls, sibling `.env` reads, personal-data imports, OpenSpec
  artifacts or sibling-repository edits. The older implementation plan/wireframe are unchanged.
- Full parity is not claimed. Next safe units: upload preparation/persistence; reading
  confirm/correct/unverify with server-side range rules and audit history; then expanded
  consultation/PDFs, critical acknowledgement and broader settings. Do not enable review
  edits before range verdicts, trend eligibility and spoken interpretations remain consistent.

Additional optional provider adapters are not prerequisites for these demo milestones.
Inventory the older backend's non-Gemini capabilities so nothing is silently lost, but
schedule optional provider work separately after the complete zero-key experience works.

## Validation and completion

For each feature, add unit/API/browser tests appropriate to its scope, check types,
produce a frontend export, and report what is real, demo-backed, key-gated, or unverified.
The operator authorized continuing without input while they are away: proceed through
coherent tested commits, recording blockers instead of expanding into risky/unapproved work.
Do not use OpenSpec. For any subsequent authorized subagent, use
`hai-proxy-openai/gpt-6-astra:max` (GPT-6 Astra, max thinking).

At Docker integration gates, verify without `.env` or configured keys:

- Main UI, navigation, sample data and same-origin `/api` proxy on port 3000.
- Family/report isolation and deterministic behavior for the selected demo record.
- Missing-key responses for every provider-dependent action, with no outbound provider calls.
- Source documents, bundled audio, captions and PDFs served correctly.
- Persistence across an ordinary restart without silently duplicating seed records.
- Explicit reset behavior; never delete the operator's existing volumes as test cleanup.
- 320px phone through laptop layouts, keyboard access, 48px controls, reduced motion,
  loading/error/empty states, and cancellation of stale audio/requests.
- No secrets or personal records staged; no runtime imports or file dependencies on sibling repos.

Do not claim the older repositories are ready to retire until a screen/API parity
checklist accounts for every capability as implemented, deliberately excluded, or deferred.
The earlier implementation plan and voice wireframe remain preserved unchanged.
