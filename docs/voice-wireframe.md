# Labwise Voice-First Prototype — 1-Page Screen Wireframe

**Target:** Mobile-FxA (`390px` viewport, adapted from existing Expo Web setup into `labwise-monorepo`)  
**Palette:** Canvas `#F5F4F8` · Paper `#FFFFFF` · Plum `#624B86` · Teal `#216C65` · Amber `#8B5B17` · Red `#A63742` · Min Touch Target `48px`

---

## 1. Mobile Screen Wireframe (Single-Screen Voice-First Flow)

```text
┌─────────────────────────────────────────────┐
│  Labwise   [● Demo Mode]  [Hinglish ▾]  ⚙  │  <- Header (#624B86 Plum accent)
├─────────────────────────────────────────────┤
│  ⚠ API key not set — Using Demo Mode        │  <- Shown ONLY if Live AI triggered
│    [Enter API Key]   [Continue Demo]        │     without GEMINI_API_KEY
├─────────────────────────────────────────────┤
│  1. ACTIVE LAB REPORT                       │
│  ┌───────────────────────────────────────┐  │
│  │ 📄 Rajesh Sharma · Thyrocare · 18 Nov │  │  <- Tap to switch sample report
│  │  🔴 2 High   🟡 3 Borderline  🟢 2 OK │  │     (1-tap instant Demo Mode)
│  └───────────────────────────────────────┘  │
│  [ + Upload PDF / Photo Report ]            │  <- Live extraction (PDF/JPG/PNG)
├─────────────────────────────────────────────┤
│                                             │
│  2. ASK BY VOICE                            │
│                ╭───────────╮                │
│               │    🎙️     │                │  <- 96px pulsing Teal/Plum button
│               │  BOLIYE   │                │     Listening -> animated waveform
│                ╰───────────╯                │     Low audio -> asks to confirm
│       "Tap karke apna sawaal poochein"      │
│                                             │
│  Quick-Tap Chips (Demo + Noisy-Audio Fallback):
│  [Meri sugar aur thyroid report kaisi hai?] │
│  [Kya chinta ki baat hai?]  [Doctor sawaal] │
├─────────────────────────────────────────────┤
│  3. VOICE ANSWER + SYNCED BIOMARKER CARD    │
│  ┌───────────────────────────────────────┐  │
│  │ ▶ ▮▯▮▮▯▮▯▮▯  0:18 / 0:22   [Replay]  │  │  <- Auto-plays warm vernacular
│  │                                       │  │     audio (<25s, Hinglish/Hindi)
│  │ "Rajesh ji, aapka HbA1c (pichhle 3    │  │
│  │  mahine ka average sugar) 7.4% hai    │  │  <- Plain-language transcript +
│  │  jo normal se thoda zyada hai..."     │  │     jargon translation highlight
│  │                                       │  │
│  │ ℹ Yeh saral jaankari hai, diagnosis   │  │  <- Mandatory spoken + visible
│  │   nahi — doctor se zaroor milein.     │  │     medical disclaimer
│  └───────────────────────────────────────┘  │
│                                             │
│  HIGHLIGHTED BIOMARKERS (Synced to Answer)  │
│  ┌───────────────────────────────────────┐  │
│  │ HbA1c (3-Month Sugar)      [🔴 HIGH]  │  │  <- High-contrast badge + tabular
│  │ 7.4 %   (Normal: < 5.7 %)             │  │     numerals, 1-line explanation
│  ├───────────────────────────────────────┤  │
│  │ TSH (Thyroid Hormone)      [🔴 HIGH]  │  │
│  │ 6.8 µIU/mL  (Normal: 0.4–4.2)         │  │
│  ├───────────────────────────────────────┤  │
│  │ Fasting Sugar         [🟡 BORDERLINE] │  │
│  │ 138 mg/dL   (Normal: 70–100)          │  │
│  └───────────────────────────────────────┘  │
│                                             │
│  ┌───────────────────────────────────────┐  │
│  │  📋 View / Download 1-Page Doctor PDF │  │  <- Opens clean summary & exports
│  └───────────────────────────────────────┘  │     1-page PDF via backend pdf-lib
└─────────────────────────────────────────────┘
```

---

## 2. End-to-End Interaction & Fallback Flow

```mermaid
flowchart TD
    A["App Opens (No Login)"] --> B["Demo Sample Report Pre-Loaded"]
    B --> C{"User Action"}
    C -->|"Upload PDF / Photo"| D{"GEMINI_API_KEY Present?"}
    D -->|"Yes"| E["Live Gemini Extraction -> Biomarker List"]
    D -->|"No"| F["Show 'API key not set' Banner + Settings Modal"]
    C -->|"Tap 'Boliye' Mic or Chip"| G{"Mode & Audio Quality"}
    G -->|"Noisy / Empty Audio"| H["Guardrail: Ask Confirmation + Show Chips"]
    G -->|"Demo Mode (Zero Keys)"| I["Keyword/Chip Match -> Grounded Answer + Audio"]
    G -->|"Live Mode (Key Set)"| J["Gemini STT -> Vernacular Q&A -> Gemini TTS"]
    E --> G
    I --> K["Synced Voice Player + Highlighted Biomarker Card"]
    J --> K
    K --> L["1-Page Doctor Summary View & PDF Export"]
```

---

## 3. Component & State Checklist (For Implementation Handoff)

| Section | Demo Mode (Zero Keys, `docker-compose up`) | Live Mode (`GEMINI_API_KEY` via `.env` or Settings) |
| :--- | :--- | :--- |
| **Report Ingest** | Pre-loaded Indian lab panel (7 biomarkers: Red/Amber/Green) | Real PDF/Image upload -> Gemini structured extraction |
| **Voice Input** | Tap mic (Web Speech API + keyword match) or Quick-Tap Chips | Recorded audio -> Gemini Hinglish STT (with Web Speech fallback) |
| **Voice Output** | Pre-wired plain-language response + Web Speech / bundled audio (<25s) | Gemini grounded vernacular Q&A + Gemini Hindi/Hinglish TTS |
| **Guardrails** | Never guesses; unmatched/noisy input shows confirmation + chips + disclaimer | Low-confidence check + strict report grounding + spoken/visible disclaimer |
| **Doctor Summary** | Full 1-Page Doctor Summary modal + `pdf-lib` PDF download | Same 1-Page Doctor Summary generated from uploaded report |
