# Demo video run sheet — one core flow

The flow to record is **speak → agent replies**, with no API key. The same build is what judges open.

## Before recording

1. From the repository root: `docker compose up --build -d`
2. Open **http://localhost:3000** in **Chrome** (desktop or Android). Confirm the header badge says **Demo Mode**.
3. Allow microphone access once. Close any other tab that is using the mic.
4. Select **Rajesh** in the family strip, choose the language in the header, then tap **Ask**.
5. Run the spoken pre-flight, which fakes the microphone and reproduces Chrome's `confidence: 0` quirk:

   ```sh
   cd frontend
   npm run verify:spoken
   ```

   All 15 checks must pass. If the app was just rebuilt, hard-reload once (`Cmd/Ctrl + Shift + R`) so the PWA shell is not the previous build.

## Script (about 100 seconds)

| Time | On screen | Say / do |
| --- | --- | --- |
| 0:00–0:12 | Overview, Demo Mode badge | “Lab reports are hard to read. Labwise lets you ask in your own words — Hinglish, Hindi or English.” |
| 0:12–0:22 | Tap **Ask**; show the sample report and the four suggested questions | “It works from the report already on screen. No key, no login.” |
| 0:22–0:38 | Tap **Boliye**, say the first prompt, then show the answer card | “Meri sugar aur thyroid report kaisi hai? Kya chinta ki baat hai?” |
| 0:38–0:55 | Answer audio, live captions, highlighted readings | Let the reply play. “The answer is short, spoken, and highlights only the readings it used — HbA1c, fasting sugar and TSH.” |
| 0:55–1:10 | Scroll through jargon notes and the doctor disclaimer | “Every value comes from the report; the plain-language meanings sit next to it.” |
| 1:10–1:20 | Tap the second chip: **Vitamin D aur cholesterol** | “It answers only what it can ground in the report.” |
| 1:20–1:30 | Optional: open the **1-Page Doctor PDF** | “And it turns the same report into a one-page summary for the doctor.” |
| 1:30–1:40 | Close on the Demo Mode badge / Docker command | “One command, no secret keys. Built for Bharat, in the language people actually speak.” |

## Prompts that work today

| Language | Spoken prompt | Answer highlights |
| --- | --- | --- |
| Hinglish | Meri sugar aur thyroid report kaisi hai? Kya chinta ki baat hai? | HbA1c, fasting sugar, TSH (3 cards) |
| Hinglish | Vitamin D aur cholesterol ke baare mein batao | vitamin D, LDL (2 cards) |
| Hinglish | Kya mera hemoglobin aur kidney normal hai? | hemoglobin, creatinine (2 cards) |
| Hinglish | Doctor se kya sawaal poochne chahiye? | 5 flagged readings + 3 questions |
| हिन्दी | मेरी शुगर और थायरॉइड रिपोर्ट कैसी है? क्या चिंता की बात है? | HbA1c, fasting sugar, TSH |
| हिन्दी | विटामिन डी और कोलेस्ट्रॉल के बारे में बताओ | vitamin D, LDL |
| हिन्दी | क्या मेरा हीमोग्लोबिन और किडनी सामान्य है? | hemoglobin, creatinine |
| हिन्दी | डॉक्टर से क्या सवाल पूछने चाहिए? | 5 flagged readings + 3 questions |
| English | How are my sugar and thyroid results? Should I be concerned? | HbA1c, fasting sugar, TSH |
| English | Tell me about vitamin D and cholesterol | vitamin D, LDL |
| English | Are my hemoglobin and kidney results normal? | hemoglobin, creatinine |
| English | What questions should I ask my doctor? | 5 flagged readings + 3 questions |

The **overall summary** control and the fourth chip both work without a microphone. If speech is ambiguous or the browser reports a positive low confidence, the app asks to confirm instead of guessing readings — that is intentional. Re-record that line with one of the prompts above.

## Recording tips

- Capture the browser at a phone width (about **390 × 844**) for the mobile-first story; the app also centres on desktop.
- System audio must be captured so the reply is heard. The answers use the bundled warm clips, so no network key or TTS call is involved.
- Speak after the mic button shows **Sun rahe hain…** and pause for a beat after the question.
- If the answer does not auto-play, tap **Jawaab suniye**; if the mic is blocked, tap the matching chip — the same grounded answer is produced.
- Do not open Settings or show a key. Demo Mode is the point.
- Between takes, reload the page to clear the previous answer and scroll position.
- If you rebuilt the containers after this fix, hard-reload the browser once. The old image was built before the confidence sentinel fix.
