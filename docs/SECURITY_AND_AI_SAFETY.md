# Security and AI safety

Sushra AI is a **prototype using fictional data**. It is not a medical device, not clinically validated, and not connected to ABDM/ABHA.

## Access control (enforced on the server)

| Who | Can see | Can change |
|---|---|---|
| Patient | Own records, diary, timeline, trends, care plan, uploads, consents | Own diary entries; report "done" or a barrier on own tasks; upload and confirm own reports; grant or revoke consent |
| Doctor | Patients with an **active** consent (`GRANTED` and not expired) | Consultation notes and prescriptions; create, verify, reopen and cancel (own) care tasks and referrals |
| ASHA worker | Same consent rule | Home visits; start, record a barrier or verify **assigned** non-referral tasks; assisted registration |

- Revocation or expiry removes access immediately. The doctor and ASHA dashboards no longer list names or record titles of patients who stopped sharing (P01 fix).
- Requests for patients the caller cannot access return **404**, not 403, so the API doesn't reveal whether a patient exists.
- AI wording for explanations requires the patient's own **active** `AI_REPORT_EXPLANATION` consent. An expired consent is refused (P01 fix).

## Professional verification

- Self-registered doctors and ASHA workers are **`PENDING`**. The fictional seeded accounts are **`DEMO_VERIFIED`** and labelled "Demo account · fictional registration".
- Nothing in the app marks anyone `VERIFIED`: no administrator workflow exists yet.
- Patients see "identity not checked by Sushra AI" before sharing with an unverified professional.

## Abuse protection

- **Rate limits** (in memory, per Render instance):

  | What | Limit |
  |---|---|
  | Failed sign-ins per IP | 20 / 15 min |
  | Failed sign-ins per account | 8 / 15 min (the right password doesn't bypass the lock) |
  | Registrations per IP | 20 / h |
  | AI explanations per user | 10 / min |
  | Assistant interpret per user | 30 / min |
  | TTS per user | 40 / min |
  | Studio voice sessions per user | 10 / min |
  | Report uploads per user | 10 / 10 min |

  Over the limit, the API returns 429 with `Retry-After`.
- Sign-in and registration are refused with a clear message if `SESSION_SECRET` is missing or short.
- All inputs are validated with Zod on the server. Measurements, tasks and confirmed report values have their own plausibility rules.

## Uploaded documents (untrusted input)

- Only PDF, PNG or JPEG are accepted, identified by **magic bytes** (the file name and declared type are ignored). Limits: 5 MB, at most 10 PDF pages, image decode limited to 40 MP.
- Images are re-encoded with `sharp`, which strips metadata, before OCR.
- Extracted text is parsed by **deterministic patterns only**. It is never sent to an LLM, never executed, and never rendered as HTML. The synthetic sample includes a fake "ignore previous instructions" line, and tests confirm it's ignored.
- **No invented values.** A missing unit, range or date stays empty and is flagged. Unrecognised test names and OCR-mangled units are flagged. Nothing is saved until the patient ticks "I have compared these values" and confirms.
- The original file is kept, as evidence, with a SHA-256 hash (duplicate detection). It's served only to the owner or a consented care-team member, with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`.

## Voice and LLM guardrails

- **One guarded executor** for every channel: Zod-whitelisted intents, confirmation before changes, and verification of the result.
- **Human-only actions:** consent, clinical notes, care tasks, report confirmation and appointment submission. The APIs reject the voice channel for these.
- **Health-diary values** (BP, glucose, weight, symptoms) are parsed **deterministically** from the person's own words and shown for confirmation. The optional LLM cannot propose them. Studio voice passes only the user's words (`log_health_entry`); the browser parses them.
- **Studio voice** uses a 2-minute HMAC token per signed-in user. No transcripts or audio are stored, and audit events record action names only.

## Clinical safety rules (prototype — need clinical review before any real use)

- **No diagnosis, no prescribing, no unsupported reassurance.** Explanations use only the report's own values and printed ranges, and always end with "talk to a doctor".
- **Warning signs in what a patient says** trigger "call 108" guidance before anything else: chest pain, breathing difficulty, fainting, stroke signs, fits, heavy bleeding (`RED_FLAG_CODES` in `src/lib/health-diary.ts`).
- **Readings far outside usual ranges** trigger care-seeking guidance:
  - BP ≥ 180 systolic, ≥ 120 diastolic, or < 90 systolic.
  - Glucose < 70 or > 300 mg/dL.

  These thresholds are **prototype values chosen by the developers, not clinician-approved rules**.
- **Trends compare only compatible readings:** same test or kind, same unit, and the same glucose context (fasting vs after food). Lab and home readings are never merged, and trends are labelled "not a diagnosis or a prediction".
- **Care tasks:** a referral is never closed by the patient's own report. Only a doctor can verify it, and only with an evidence note.
