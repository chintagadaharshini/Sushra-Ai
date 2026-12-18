# Feature roadmap

Status: ✅ implemented and tested · 🟡 partial · ⬜ backlog (not started)

## Phase 1 — pre-hackathon baseline (`dev/sushra-2.0`)

| Module | Status | Notes |
|---|---|---|
| P01 PostgreSQL migration | ✅ | Prisma `postgresql` with `@prisma/adapter-pg`; 5 migrations; seeding only when the database is empty; backup and recovery documented |
| P01 Security fixes | ✅ | AI-consent expiry; dashboard privacy after revocation; ASHA statistics over all visits; honest verification labels (PENDING / DEMO_VERIFIED); rate limits; dropped-command bug |
| P01 Professional verification workflow | 🟡 | Statuses and labels exist; there is **no administrator review flow** to set `VERIFIED` |
| P02 Report upload | ✅ | PDF text and OCR (English) → editable, flagged preview → explicit confirmation → record with source lines, original file and duplicate detection |
| P02 Multilingual report OCR, scanned PDFs | ⬜ | Telugu/Hindi OCR data and PDF page rasterisation are not included |
| P03 Voice health diary | ✅ | BP, glucose (with context), weight and symptoms in Te/Hi/En, by browser and Studio voice; confirm before saving; 108 guidance |
| P03 Voice: tasks and follow-ups navigation | ✅ | "show my care plan / follow-ups / referrals" |
| P03 Voice: report "done" on a task by voice | ⬜ | Deliberately on-screen only for now |
| P03 Telugu STT, latency, reconnection | 🟡 | Studio voice uses Saaras v4 keyterms and a WebSocket. Automatic reconnection after a dropped socket isn't implemented: the user taps Start again. |
| P04 Unified timeline | ✅ | Reports, consultations, prescriptions, ASHA visits, readings, symptoms, appointments and care tasks; type and date filters |
| P04 Trends | ✅ | Haemoglobin, fasting glucose, HbA1c, cholesterol (lab) and BP, glucose, weight (home); compatible readings only; previous, latest and change; source links |
| P05 Care tasks and referrals | ✅ | Model, state machine, events, APIs, all three dashboards, timeline |
| P05 Notifications (SMS/WhatsApp) | ⬜ | |
| P06 UI/UX and accessibility | 🟡 | 44 px targets, mobile layout (tested at 375 px), clear errors and loading states, regional-language voice. Labels on new pages are English only. |
| P07 Tests | ✅ | See TEST_RESULTS.md |

## Phase 2 — hackathon enhancement candidates (backlog only; do not start before the briefs)

| Id | Idea | Reusable foundation already in place |
|---|---|---|
| H01 | AI voice triage (restricted demo, clinician-reviewed warning signs, human escalation) | `parseSymptoms` + `RED_FLAG_CODES`; emergency-first response pattern; `SymptomEntry` with `redFlag` |
| H02 | Closed-loop referral intelligence | `CareTask` (type `REFERRAL`) + `CareTaskEvent` history, `patientBarrier`, assignee ASHA, doctor-only verification, overdue logic |
| H03 | AI teach-back and aftercare | Care tasks hold the doctor-approved instructions (`description`); voice infrastructure; events for "understood / unclear" |
| H04 | Clinical copilot (source-linked summaries, drafts) | Timeline + trends APIs (care-team view with consent), `LabResult.sourceText` evidence, explanation `evidence` field |
| H05 | Healthcare impact dashboard | `CareTaskEvent` timestamps (time to completion), barrier counts, `AuditEvent` (voice vs UI actions), extraction flags. Synthetic vs real data must be labelled. |
| H06 | AI trust and accountability engine | Evidence on every explanation item, patient-confirmed extraction status, consent records, audit log. Model and rule version tracking still to add. |
