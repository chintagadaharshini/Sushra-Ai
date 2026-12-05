# Test results — Sushra AI 2.0 pre-hackathon branch (`dev/sushra-2.0`)

**Executed on 5 Dec 2026** in the development sandbox:
- Linux, Node 22, Python 3.13.
- PostgreSQL 16 (local).
- Google Chrome through Playwright.

Every number below comes from an actual run. Anything not run is listed under "Not executed".

## Baseline (before any 2.0 change, commit `dcfce90`)

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run build` | pass |
| `npm test` (Vitest) | 112 / 112 |
| pytest (voice agent) | 10 / 10 |
| `npm run e2e` (Playwright) | 22 passed, **1 failed** (Scenario 6b: a follow-up command typed while the previous one was still running was silently dropped — a real bug, fixed in P01), 2 opt-in skipped |

## Final (commit `33747cd` and later docs)

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run build` | pass |
| `npm test` (Vitest, against PostgreSQL) | **179 / 179** in 11 files |
| pytest (`voice-agent/tests`, `SV_LOOPBACK_TEST=1`) | **13 / 13** |
| `npm run e2e` (Playwright, Chrome) | **36 passed**, 2 opt-in skipped, in **3 consecutive full runs** with a fresh server each |
| Studio voice loopback — audio (opt-in) | pass: bot audio reaches the speakers over the WebSocket (RMS 0.26, AudioContext running, default autoplay policy) |
| Studio voice loopback — tool calls (opt-in) | pass: navigate → open record → Telugu explanation → confirmed change; Aadhaar field rejected; identity from the signed token |

### Vitest by file

| File | Tests | What it covers |
|---|---|---|
| `intents.test.ts` | 58 | Trilingual intent recognition |
| `executor.test.ts` | 31 | Voice executor, including 10 health-diary flows: confirm/decline, never guess, emergency first, failed save reported, LLM can't add values |
| `health-diary.test.ts` | 19 | BP, glucose and weight parsing (Te/Hi/En, Indic digits), plausibility, warnings, comparability, symptoms |
| `care-tasks.test.ts` | 12 | State machine; API: creation rules, voice refused, patient can't verify, referral is doctor-only, unrelated ASHA blocked, events logged, consent cutoff |
| `report-upload.test.ts` | 11 | Extraction (no invented ranges, injection line ignored, OCR-mangled unit flagged, dates); disguised, empty and oversized files; duplicate; confirm validation; source lines in explanations; file access; **real OCR of the PNG** |
| `access-control.test.ts` | 11 | Ownership and provider isolation |
| `roles.test.ts` | 11 | Registration and care-team access |
| `security.test.ts` | 9 | P01 fixes on real handlers and dashboards. **3 of these fail on the pre-fix code and pass now:** AI-consent expiry, dashboard privacy after revocation, ASHA statistics over all visits |
| `speech.test.ts` | 6 | Speech adapter |
| `timeline.test.ts` | 6 | Diary API validation, timeline filters, care access needs active consent, trends keep fasting and after-food glucose apart |
| `explain.test.ts` | 5 | Grounded explanations |

### Playwright (Chrome) — 36 tests

- **Care tasks (6):** the closed loop across doctor → patient → ASHA → doctor. The referral isn't confirmed by the patient's report; ASHA can't confirm a referral; voice opens the care plan in Telugu.
- **Health diary (6):** BP by voice → confirm → timeline; Telugu "no" saves nothing; emergency guidance; typed form validation; trends; doctor view; **mobile 375 px with no horizontal overflow and 44 px touch targets**.
- **Report upload (1):** PDF → flagged preview → explicit confirmation → record with source lines and original file → Telugu explanation with evidence → duplicate detected.
- **Roles (7), browser-voice Sarvam TTS (2), scenarios (14):** all pre-existing features, unchanged behaviour.

## Not executed (honest gaps)

- **Live Sarvam Saaras/Bulbul and Groq:** no API keys or network access from the sandbox. Browser-voice TTS was tested against a stubbed `/api/tts`; Studio voice with loopback bots that replace Sarvam/Groq.
- **Real microphone speech recognition:** headless Chrome has no speech service. Typed commands enter the same pipeline right after speech-to-text.
- **The Render deployment of this branch:** not pushed, per instructions. OCR memory use on Render's free 512 MB instance is unverified.
- **`prisma migrate deploy` with the native engine:** the engine binary can't be downloaded here. The same migrations were applied with Prisma's own schema engine (wasm build matching 7.10.1, `applyMigrations`). The upgrade from a database at `dcfce90` with existing rows was simulated: the demo professionals became `DEMO_VERIFIED`, self-registered ones stayed `PENDING`, and no rows were lost.

## Flaky-test history (resolved, kept for transparency)

- **"doctor … adds a note" and Scenario 6b** were intermittent when many specs ran on a slow machine. Instrumented runs showed the app processed every command it received; the lost commands never reached the input.
- **Cause:** the assistant panel animates and auto-minimises when a page form takes focus, and the test typed while the panel was closing.
- **Fix:** the Playwright `say()` helper now waits for the input, retries typing if the panel closes, and confirms the command appears in the conversation (commit `dc6f3da`). Since then: 3 / 3 full runs green.
- **Report-upload rate limit:** repeated runs against one long-lived server hit the in-memory upload limit (10 per 10 minutes per user). The limiter worked as designed. Test runs use a fresh server.

## How to reproduce

```bash
# PostgreSQL running locally; databases sushra (app) and sushra_test (unit tests)
npm run typecheck && npm run build && npm test
node scripts/apply-migrations-offline.mjs && npm run db:seed && npm start &   # app on :3000
npm run e2e
cd voice-agent && SV_LOOPBACK_TEST=1 python -m pytest -q tests
# Opt-in Studio voice loopbacks:
SV_LOOPBACK_TEST=audio python voice-agent/server.py & STUDIO_AUDIO_TEST=1 npm run e2e -- studio-audio -g audio
SV_LOOPBACK_TEST=1 python voice-agent/server.py & STUDIO_ACTION_TEST=1 npm run e2e -- studio-audio -g actions
```
