# Evidence: R1 multilingual voice workflow

**Team code:** `HWA26-RKBB` · **Branch:** `main` at `2eb36ca` · **Verified:** 2026-12-20

This file maps each R1 requirement to its implementation, its tests and the results of an actual run. Requirement wording and acceptance criteria: [docs/R1/REQUIREMENTS.md](docs/R1/REQUIREMENTS.md). Full test log and environment: [docs/R1/TESTING.md](docs/R1/TESTING.md).

**Execution status:** ✅ **Executed, pass** (run on 2026-12-20) · 🟡 **Partly verified** (part of the requirement was not tested or not implemented) · ⬜ **Not executed**

Screenshot and demo-video fields are left blank on purpose. They will be filled in once captured.

---

### R1-01 · Commands in English, Telugu and Hindi

| | |
|---|---|
| Implementation | `src/lib/voice/intents.ts`, `src/lib/voice/responses.ts`, `src/lib/health-diary.ts` (`normalizeDiary`: Telugu and Devanagari digits) |
| Tests | `tests/benchmark/eval-commands.ts` + `voice-benchmark.test.ts`, `tests/unit/voice-tuning.test.ts`, `tests/unit/r1-executor.test.ts`, `e2e/r1-asha-voice.spec.ts` (English, Telugu, Hindi cases) |
| Verified result | Text intent accuracy en 14/14, te 13/13, hi 13/13. Browser test passes in all three languages |
| Execution status | 🟡 Text commands ✅. Live speech ⬜ not measured |
| Screenshot | |
| Demo video timestamp | |

### R1-02 · Open records by voice

| | |
|---|---|
| Implementation | `src/lib/voice/intents.ts` (`OPEN_PATIENTS`, `OPEN_HEALTH_RECORDS`, `SELECT_PATIENT`, `parsePatientSelection`), `src/lib/voice/executor.ts` (`executeCareIntent`, `selectPatient`, `activatePatient`), `src/lib/voice/names.ts`, `src/app/api/care/patients/route.ts`, `src/server/care.ts` (`listCarePatients`), `src/app/(app)/(care)/patients/voice-context.tsx` |
| Tests | `tests/unit/r1-executor.test.ts` (`SELECT_PATIENT`, 5 tests), `tests/unit/voice-tuning.test.ts` (routing, name matching), `e2e/r1-asha-voice.spec.ts` ("select patient 20") |
| Verified result | Benchmark: `OPEN_PATIENTS` 3/3, `OPEN_HEALTH_RECORDS` 3/3, `SELECT_PATIENT` 8/8. Browser: "select patient 20" opens that patient's page showing `#20` |
| Execution status | 🟡 List and patient page ✅. Opening a *specific* record inside a patient by voice is not implemented (tap, then "explain it") |
| Screenshot | |
| Demo video timestamp | |

### R1-03 · Add a home visit by voice

| | |
|---|---|
| Implementation | `src/lib/voice/visit.ts`, `src/lib/voice/executor.ts` (`proposeVisit`, `saveVisit`), `src/app/api/care/patients/[id]/records/route.ts`, `src/lib/domain.ts` (`ashaVisitSchema`), `voice-agent/actions.py` (`add_visit`) |
| Tests | `tests/unit/r1-executor.test.ts` (`ADD_VISIT`, 12 tests), `tests/unit/voice-tuning.test.ts` (visit parsing, 6 tests), `e2e/r1-asha-voice.spec.ts` (tests 1 and 2), `voice-agent/tests/test_actions.py` |
| Verified result | Benchmark `ADD_VISIT` 11/11 intents. All BP, weight, glucose and notes slots correct. Browser: visit saved once with the spoken values |
| Execution status | ✅ |
| Screenshot | |
| Demo video timestamp | |

### R1-04 · Set a reminder by voice

| | |
|---|---|
| Implementation | `src/lib/reminders.ts`, `src/lib/voice/executor.ts` (`proposeReminder`, `saveReminder`), `src/app/api/reminders/route.ts`, `src/app/api/reminders/[id]/route.ts`, `src/server/reminders.ts`, `src/components/care/reminders-card.tsx`, `prisma/migrations/20261218000000_reminders/migration.sql`, `voice-agent/actions.py` (`set_reminder`) |
| Tests | `tests/unit/r1-executor.test.ts` (`SET_REMINDER`, 4 tests), `tests/unit/voice-tuning.test.ts` (IST date and time, 5 tests), `tests/unit/reminders.test.ts` (database, 3 tests), `e2e/r1-asha-voice.spec.ts` (test 5) |
| Verified result | Benchmark `SET_REMINDER` 9/9. Day offset, time and title all correct. Database tests 3/3. Browser: confirmed reminder appears on the dashboard |
| Execution status | ✅ (no notifications by design) |
| Screenshot | |
| Demo video timestamp | |

### R1-05 · Speech recognition in three languages

| | |
|---|---|
| Implementation | `src/lib/voice/speech.ts` (Web Speech API; `en-IN`, `hi-IN`, `te-IN` from `src/lib/domain.ts`), `src/components/assistant/use-studio-voice.ts`, `voice-agent/bot.py`, `voice-agent/stt_provider.py` (Sarvam Saaras by default; optional local hybrid STT) |
| Tests | `tests/unit/speech.test.ts` (adapter errors), `voice-agent/tests/test_local_stt.py` (decoder mocked) |
| Verified result | 6/6 and the voice-agent suite 24/24 pass. Recognition quality on real audio: no measurement exists |
| Execution status | 🟡 Configuration and adapters ✅. Live recognition ⬜ |
| Screenshot | |
| Demo video timestamp | |

### R1-06 · Intent detection

| | |
|---|---|
| Implementation | `src/lib/voice/intents.ts` (`recognize`, `intentSchema`), `src/lib/voice/executor.ts` (LLM fallback only for `UNKNOWN`, schema-validated), `src/app/api/assistant/interpret/route.ts` |
| Tests | `tests/benchmark/voice-benchmark.test.ts`, `tests/unit/intents.test.ts` (58, regression), `tests/unit/voice-tuning.test.ts` |
| Verified result | **40/40 (100.0%)** text intent accuracy on the frozen set. Baseline before R1: 12/40 (30.0%) |
| Execution status | ✅ (text) |
| Screenshot | |
| Demo video timestamp | |

### R1-07 · Slot extraction

| | |
|---|---|
| Implementation | `src/lib/voice/visit.ts` (`parseVisit`), `src/lib/reminders.ts` (`parseReminderText`), `src/lib/voice/intents.ts` (`parsePatientSelection`), `src/lib/voice/names.ts` (`matchPatients`) |
| Tests | `tests/benchmark/voice-benchmark.test.ts`, `tests/unit/voice-tuning.test.ts` |
| Verified result | **60/60 (100.0%)** slot accuracy on the frozen set. Baseline before R1: 0/60 |
| Execution status | ✅ (text) |
| Screenshot | |
| Demo video timestamp | |

### R1-08 · Confirmation before saving

| | |
|---|---|
| Implementation | `src/lib/voice/executor.ts` (`handleUtterance`: pending cleared before save; `saveVisit` and `saveReminder` read back by id), `src/components/assistant/voice-assistant.tsx` (confirmation card), `src/components/assistant/use-assistant-engine.ts` (`verifySaved`) |
| Tests | `tests/unit/r1-executor.test.ts` ("zero writes before confirmation; yes saves exactly once and verifies", "no saves nothing", "failed or unverified save reports failure honestly", patient-change cases), `e2e/r1-asha-voice.spec.ts` (tests 1, 2 and 5) |
| Verified result | Browser: 0 record POSTs before Yes and exactly 1 after; Telugu "No": 0 POSTs and records unchanged |
| Execution status | ✅ |
| Screenshot | |
| Demo video timestamp | |

### R1-09 · Workspace of 20+ patients from one login

| | |
|---|---|
| Implementation | `prisma/seed-asha-workspace.ts` (called from `prisma/seed.ts`), `src/server/care.ts` (`listCarePatients` numbering), `src/app/(app)/(care)/patients/page.tsx`, `src/components/dashboards/asha-dashboard.tsx` |
| Tests | `tests/unit/reminders.test.ts` (seeded reminders), `e2e/r1-asha-voice.spec.ts` (patient #20, revoked patient) |
| Verified result | Database query: **26** active care-access consents for the demo ASHA account (25 workspace + 1 base); revoked patient present and `REVOKED`; 8 seeded visits; 2 reminders (1 overdue). Re-running the seed twice left the counts unchanged |
| Execution status | ✅ (seed data, fictional) |
| Screenshot | |
| Demo video timestamp | |

### R1-10 · Intent and slot accuracy ≥ 85% (repository target)

| | |
|---|---|
| Implementation | `tests/benchmark/voice-benchmark.test.ts` (threshold assertions) |
| Tests | `npx vitest run --config vitest.benchmark.config.mts` |
| Verified result | 38/38 tests pass. Intent 40/40, slots 60/60. Output identical to `tests/benchmark/results/after-rules.txt` |
| Execution status | ✅ text commands · ⬜ live speech |
| Screenshot | |
| Demo video timestamp | |

### R1-11 · Transcript → confirmation in under 4 s (repository target)

| | |
|---|---|
| Implementation | Client-side executor (no server round trip before the card) |
| Tests | `e2e/r1-asha-voice.spec.ts` (latency, 20 runs), `tests/unit/r1-executor.test.ts` (executor-only, 20 runs) |
| Verified result | Browser: median 29 ms / max 59 ms (run 1), median 33 ms / max 59 ms (run 2). Executor only: median 0.33 ms / max 0.61 ms. Speech-to-text time not included |
| Execution status | ✅ |
| Screenshot | |
| Demo video timestamp | |

### R1-12 · Safe access (consent, no guessing)

| | |
|---|---|
| Implementation | `src/server/care.ts` (`activeCareConsent`, `canViewPatient`), `src/server/reminders.ts`, `src/app/api/care/patients/[id]/records/route.ts`, `src/lib/voice/names.ts`, `src/lib/voice/executor.ts` (`selectPatient`) |
| Tests | `e2e/r1-asha-voice.spec.ts` (tests 3 and 4), `tests/unit/reminders.test.ts`, `tests/unit/roles.test.ts`, `tests/unit/r1-executor.test.ts` (ambiguous and unknown names) |
| Verified result | Revoked patient: page 404, visit POST 404, reminder POST 404, not found by voice. Doctor voice-channel clinical POST refused. "Sunita" → choice of 2, not a guess |
| Execution status | ✅ |
| Screenshot | |
| Demo video timestamp | |

---

## Overall test runs (2026-12-20, `main` at `2eb36ca`)

| Suite | Result |
|---|---|
| R1 benchmark config | 38/38 |
| Isolated suite (no database) | 202/202 |
| Database-backed Vitest, R1 and related files | 34/34 |
| Full default Vitest | 327/329. The 2 failures are R3 tests that need a separate `sushra_regression` database (not R1) |
| Playwright `e2e/r1-asha-voice.spec.ts` | 6/6, in two consecutive runs |
| Voice agent pytest | 24/24 |
| `tsc --noEmit` · `next build` | pass · pass |

## R1 contributions not on `main`

These are **not** counted as implemented above.

| Commits | Content | Status |
|---|---|---|
| `d6c9fc0` | Studio voice: Saaras STT turn and retry hardening; a spoken "yes" cannot confirm a health-diary entry | Unmerged. Its own tests pass (3 + 47) in a temporary copy. Conflicts with `main` in 4 files |
| `aaed255`, `c7eadf8` | `npm run test:r1` script; test that an empty name selects nobody | Unmerged. Merges cleanly. Behaviour already holds on `main` |

## Previously recorded evidence

- `tests/benchmark/results/baseline.txt` and `after-rules.txt`: benchmark before and after the R1 rules (2026-12-18).
- `docs/evidence/r1-benchmark.txt`: console capture of the benchmark from a team machine (2026-12-19), stored as UTF-16.
