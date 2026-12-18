# Known limitations

## Verified vs. unverified
- See [TEST_RESULTS.md](TEST_RESULTS.md) for exactly what was executed and the results.
- **Not verified here:**
  - Live Sarvam Saaras/Bulbul and Groq calls: no API keys and no network access to them in the build sandbox.
  - Real microphone speech recognition: headless Chrome has no speech service.
  - The Render deployment of this branch.
- Typed commands run the identical pipeline after the speech-to-text step. Studio voice's WebSocket transport, audio playback and tool bridge are tested end to end with loopback bots that replace Sarvam/Groq.

## Voice
- Browser voice depends on the browser's speech service: best in Chrome/Edge; Safari varies; Firefox has none.
- Telugu speech **output** needs a Telugu voice installed on the device (often missing on Windows). Text is always shown.
- Language is chosen explicitly (EN/हिं/తె). Automatic language detection is not enabled.
- The deterministic intent engine covers the documented commands and common variations; very free-form phrasing may
  need the optional LLM fallback (browser voice) or Studio voice (Groq).
- Studio voice language is fixed per session; switching language reconnects.

## Data & integration
- Seeded data is fictional. No live ABDM/ABHA connectivity; the sandbox adapter is an interface plus stub that refuses safely.
- In-app sharing consents are not ABDM consent artefacts. Appointment requests stay "not yet confirmed": no facility workflow exists yet.
- Doctor registration numbers are not checked against the medical council, and ASHA IDs are self-declared: both show "Verification pending". The fictional seeded accounts show "Demo account · fictional registration". There's no administrator verification workflow, and no password reset.
- FHIR export uses local demo codes (not validated LOINC/SNOMED) and is not checked against ABDM FHIR profiles.
- Facility directory is fictional; there is no geolocation or live availability.

## Platform
- Sign-in is email/mobile + password with a signed cookie; there is no OTP or ABHA login.
- The Studio voice server handles each session in-process (one Render instance); scale-out is out of scope.
- **Render free plan:** both services sleep after ~15 idle minutes; the first request takes 30–60 s (the app shows "Waking the Sarvam voice service…"). Data lives in PostgreSQL and survives restarts; a **free Render Postgres database expires 30 days after creation** (14-day grace period to upgrade) — use a paid instance or another provider such as Neon for longer-lived data. See docs/DEPLOYMENT.md.

## Pre-hackathon 2.0 modules
- **Health diary:**
  - The voice parser covers common phrasings in English, Hindi and Telugu, with digits in any script. Number words ("one thirty over eighty-five") are not parsed; the patient is asked again.
  - Warning-sign and out-of-range thresholds are prototype values, not clinician-approved.
- **Trends:** charts have one or two series. There's no unit conversion between mg/dL and mmol/L; these are shown as separate series by design.
- **Care tasks:**
  - No notifications (SMS or push), and no facility-side confirmation of referrals: a doctor confirms with an evidence note.
  - Only doctors create tasks.
- **Report upload:**
  - Tabular lab reports in English only. Multi-column layouts, handwritten reports and non-English labels are not parsed and must be entered by hand in the preview.
  - Scanned PDFs (no text layer) aren't OCR'd; upload a photo instead.
  - OCR on Render's free instance may run out of memory (see DEPLOYMENT.md).
- **Rate limits** are per process and reset on restart.
