# Evidence

**Team code:** `HWA26-RKBB` · **Branch:** `main` at `2eb36ca`

This file maps each requirement to its implementation, its tests and the results of an actual run. It covers R1, R2, R3, R4, R5 and NFR. The requirement folders at the repository root ([R1](R1/R1.md) · [R2](R2/R2.md) · [R3](R3/R3.md) · [R4](R4/R4.md) · [R5](R5/R5.md) · [NFR](NFR/NFR.md)) describe each requirement and list its files.

**Execution status:** ✅ **Executed, pass** · 🟡 **Partly verified** (part of the requirement was not tested or not implemented) · ⬜ **Not executed** · 📝 **Recorded by the team** (result taken from a team document, not re-run here)

Unless stated otherwise, "executed" means the verification run on **2026-12-20** against `main` at `2eb36ca`. Its environment and commands are in [R1/TESTING.md](R1/TESTING.md). No tests were run while the repository was being reorganised.

Screenshot and demo-video fields are left blank on purpose. They will be filled in once captured.

## Summary

| Requirement | Implemented on `main` | Verification |
|---|---|---|
| [R1 · Multilingual voice workflow](#r1--multilingual-voice-workflow-for-asha-workers) | Yes | ✅ Unit, database, browser and voice-agent tests. Text intent 40/40, slots 60/60. ⬜ Live speech |
| [R2 · Health trends](#r2--health-trends) | Yes | ✅ Unit tests. ⬜ Browser tests |
| [R3 · Secure QR sharing and encryption](#r3--secure-qr-sharing-and-encryption) | Yes | 🟡 1 of 3 unit tests run here (2 need a separate database). 📝 Team-recorded checks |
| [R4 · Roles, audit log and rate limits](#r4--roles-audit-log-and-rate-limits) | Yes | ✅ 17/17 unit tests |
| [R5 · Languages and accessibility](#r5--languages-and-accessibility) | Yes | ✅ Unit tests. 📝 Team-recorded browser, axe and Lighthouse results |
| [NFR · Performance, tests, one-command setup](#nfr--non-functional-requirements) | Yes | ✅ Performance, coverage, main flow, `npm run up`. ⬜ Live speech timing, Docker |

---

## R1 · Multilingual voice workflow for ASHA workers

Requirement wording and acceptance criteria: [R1/REQUIREMENTS.md](R1/REQUIREMENTS.md). Files: [R1/FILES.md](R1/FILES.md).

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

## R2 · Health trends

Description: [R2/R2.md](R2/R2.md). Files: [R2/FILES.md](R2/FILES.md).

### R2-01 · Lab and home-reading trends with grouped filters

| | |
|---|---|
| Implementation | `src/server/health-timeline.ts` (`buildTrends`), `src/lib/trend-groups.ts`, `src/lib/report-extract.ts`, `src/app/api/trends/route.ts`, `src/components/health/trends-view.tsx`, `src/components/app/trend-chart.tsx`, `src/app/(app)/(patient)/trends/page.tsx` |
| Tests | `tests/unit/trends.test.ts`, `e2e/trends.spec.ts` |
| Verified result | `trends.test.ts` passed (database-backed). It covers all 19 lab series, exact filters, date range, unit separation, reference bands and consent-scoped access |
| Execution status | 🟡 Unit ✅. Browser tests (4) ⬜ |
| Screenshot | |
| Demo video timestamp | |

---

## R3 · Secure QR sharing and encryption

Description, demo and the team's validation notes: [R3/R3.md](R3/R3.md). Files: [R3/FILES.md](R3/FILES.md).

### R3-01 · Temporary, revocable QR record sharing

| | |
|---|---|
| Implementation | `src/server/share.ts`, `src/app/api/share-links/route.ts`, `src/app/api/share-links/[id]/revoke/route.ts`, `src/app/api/share/route.ts`, `src/app/share/reader.tsx`, `src/components/temporary-sharing.tsx`, `prisma/migrations/20261219110000_r3_record_sharing/migration.sql` |
| Tests | `tests/unit/r3-sharing.test.ts` ("doctor access, ownership, audit, expiry, revocation and throttling"), `e2e/r3-sharing.spec.ts` |
| Verified result | On 2026-12-20 the unit test stopped because it needs the isolated `sushra_regression` database. 📝 R3.md records that the unit tests and 2 Chromium tests passed in a reduced workspace |
| Execution status | ⬜ here · 📝 team-recorded |
| Screenshot | |
| Demo video timestamp | |

### R3-02 · Encryption of stored health data

| | |
|---|---|
| Implementation | `src/server/record-cipher.ts`, `src/server/encrypted-client.ts`, `src/server/db.ts`, `scripts/encrypt-existing.ts` |
| Tests | `tests/unit/r3-sharing.test.ts` ("randomized encryption authenticates bytes and field labels"; "stored upload, extraction, note and numeric lab use ciphertext") |
| Verified result | On 2026-12-20 the encryption test passed. The ciphertext-at-rest test needs the `sushra_regression` database and was not run here. 📝 R3.md records it as passing |
| Execution status | 🟡 1 test ✅, 1 test ⬜ (📝 team-recorded pass) |
| Screenshot | |
| Demo video timestamp | |

R3.md also lists what remained unverified when it was written: the full application build, the complete regression suite, the Windows helper, the Render deployment and a physical phone.

---

## R4 · Roles, audit log and rate limits

Description: [R4/R4.md](R4/R4.md). Files: [R4/FILES.md](R4/FILES.md).

### R4-01 · Roles and admin audit log (R4.1)

| | |
|---|---|
| Implementation | `src/server/http.ts` (`withAuth`, `withAdmin`), `src/lib/domain.ts`, `src/app/api/admin/audit/route.ts`, `src/app/api/admin/summary/route.ts`, `src/app/(app)/admin/layout.tsx`, `src/app/(app)/admin/page.tsx`, `src/components/admin/audit-log-table.tsx` |
| Tests | `tests/unit/r4-access.test.ts` (R4.1 block) |
| Verified result | Passed: 401 when signed out, 403 for the wrong role, denials audited, admin-only audit API without personal data |
| Execution status | ✅ |
| Screenshot | |
| Demo video timestamp | |

### R4-02 · Validation and rate limits (R4.2)

| | |
|---|---|
| Implementation | `src/server/http.ts`, `src/server/api-error.ts`, `src/server/rate-limit.ts` |
| Tests | `tests/unit/r4-access.test.ts` (R4.2 block) |
| Verified result | Passed: 400 for malformed JSON and invalid fields, generic 500, 60 writes per minute then 429 with `Retry-After`, per-user limits, separate read budget of 300 per minute. Whole file: **17/17** |
| Execution status | ✅ |
| Screenshot | |
| Demo video timestamp | |

---

## R5 · Languages and accessibility

Description and demo: [R5/R5.md](R5/R5.md). Files: [R5/FILES.md](R5/FILES.md).

### R5-01 · Every screen in English, Telugu and Hindi

| | |
|---|---|
| Implementation | `src/lib/i18n/messages.ts`, `src/lib/i18n/client.tsx`, `src/lib/i18n/server.ts`, `src/lib/i18n/translate.ts`, `src/components/app/language-switch.tsx`, `src/lib/voice/store.ts` (separate assistant language) |
| Tests | `tests/unit/r5-i18n.test.ts`, `e2e/r5-languages.spec.ts` |
| Verified result | `r5-i18n.test.ts` passed: placeholders, scripts, no hard-coded English, example commands in all three languages. 📝 DEVLOG (2026-12-20): every screen of every role in three languages with no untranslated interface text |
| Execution status | ✅ unit · 📝 browser |
| Screenshot | |
| Demo video timestamp | |

### R5-02 · Read aloud

| | |
|---|---|
| Implementation | `src/components/app/read-aloud.tsx`, `src/components/app/key-alert.tsx`, `src/app/api/tts/route.ts`, `src/lib/voice/tts.ts` |
| Tests | `e2e/r5-languages.spec.ts` (Telugu key result; Hindi alert after a high reading) |
| Verified result | Not run here. The DEVLOG's R5 results do not list the read-aloud browser tests separately |
| Execution status | ⬜ |
| Screenshot | |
| Demo video timestamp | |

### R5-03 · Phone layout and accessibility

| | |
|---|---|
| Implementation | Responsive screens under `src/app/` and `src/components/` (for example `src/components/records/lab-table.tsx`) |
| Tests | `e2e/r5-languages.spec.ts` (360 px, axe WCAG 2.1 A/AA) |
| Verified result | 📝 DEVLOG (2026-12-20): no sideways scrolling at 360 px, axe WCAG 2.1 A/AA pass, Lighthouse accessibility 100 on all 21 screen and language combinations |
| Execution status | 📝 |
| Screenshot | |
| Demo video timestamp | |

### R5-04 · Introduction of at most five steps, replayable

| | |
|---|---|
| Implementation | `src/components/app/onboarding.tsx`, `src/app/(app)/help/page.tsx` |
| Tests | `tests/unit/r5-i18n.test.ts` ("at most five steps for every role"), `e2e/r5-languages.spec.ts` |
| Verified result | Unit test passed. Browser test not run here, and no separate recorded result |
| Execution status | 🟡 Unit ✅. Browser ⬜ |
| Screenshot | |
| Demo video timestamp | |

Not tested, according to R5.md and the DEVLOG: a physical phone, a screen reader, and a native-speaker review of the translations.

---

## NFR · Non-functional requirements

Description: [NFR/NFR.md](NFR/NFR.md). Files: [NFR/FILES.md](NFR/FILES.md).

| ID | Quality | Tests | Verified result | Execution status | Screenshot | Demo video timestamp |
|---|---|---|---|---|---|---|
| NFR-01 | Security and privacy | `security.test.ts`, `access-control.test.ts`, `roles.test.ts` | Passed (part of the 34/34 database-backed run) | ✅ | | |
| NFR-02 | Abuse protection | `r4-access.test.ts`, `security.test.ts` | Passed | ✅ | | |
| NFR-03 | AI and clinical safety | `explain.test.ts`, `executor.test.ts`, `r1-executor.test.ts`, `health-diary.test.ts`, `voice-agent/tests/test_actions.py` | Passed | ✅ | | |
| NFR-04 | Reliability | `http-reliability.test.ts`, `e2e/audit-delivery.spec.ts` | Unit 6/6 passed. Browser test not run | 🟡 | | |
| NFR-05 | Performance: voice action under 4 s | `npm run perf`, `e2e/r1-asha-voice.spec.ts` | 90 voice actions in 3 languages, including database saves: median 43 ms, slowest 519 ms. Speech-to-text time not included | ✅ app · ⬜ live speech | | |
| NFR-06 | Accessibility and usability | `r5-i18n.test.ts`, `e2e/r5-languages.spec.ts` | See R5 | ✅ unit · 📝 browser | | |
| NFR-07 | Portability and offline use | `voice-agent/tests/test_local_stt.py` | Passed (decoder mocked). Offline launcher not run | 🟡 | | |
| NFR-08 | Data integrity and recovery | `reminders.test.ts`; workspace seed re-run | Seed idempotent (counts unchanged after two re-runs) | ✅ | | |
| NFR-09 | Interoperability | `e2e/scenarios.spec.ts`, `access-control.test.ts` (ABDM stub refuses) | Stub test passed. FHIR browser scenario not run | 🟡 | | |
| NFR-10 | Maintainability | `tsc --noEmit`, `next build` | Both passed | ✅ | | |
| NFR-11 | Automated tests, coverage ≥ 60% | `npm test` | 377/377. Statements 80.0%, branches 70.8%, functions 80.4%, lines 83.0% | ✅ | | |
| NFR-12 | Main user flow, end to end | `tests/integration/main-flow.test.ts` | 13/13 | ✅ | | |
| NFR-13 | One-command setup | `npm run up`, `docker compose up` | `npm run up`: clean clone to running app in 6 min 17 s. Docker files not run yet | ✅ `npm run up` · ⬜ Docker | | |

Details: [NFR/PERFORMANCE_AND_TESTS.md](NFR/PERFORMANCE_AND_TESTS.md).

---

## Overall test runs (2026-12-20, `main` at `2eb36ca`)

| Suite | Result |
|---|---|
| R1 benchmark config | 38/38 |
| Isolated suite (no database; includes R1 and R4) | 202/202 |
| Database-backed Vitest, R1 and related files | 34/34 |
| Full default Vitest (all requirements) | 327/329. The 2 failures are R3 tests that need a separate `sushra_regression` database |
| Playwright `e2e/r1-asha-voice.spec.ts` | 6/6, in two consecutive runs |
| Other Playwright specs (R2, R3, R5, scenarios) | Not run |
| Voice agent pytest | 24/24 |
| `tsc --noEmit` · `next build` | pass · pass |

## Contributions not on `main`

These are **not** counted as implemented above.

| Commits | Requirement | Content | Status |
|---|---|---|---|
| `d6c9fc0` | R1 | Studio voice: Saaras STT turn and retry hardening; a spoken "yes" cannot confirm a health-diary entry | Unmerged. Its own tests pass (3 + 47) in a temporary copy. Conflicts with `main` in 4 files |
| `aaed255`, `c7eadf8` | R1 | `npm run test:r1` script; test that an empty name selects nobody | Unmerged. Merges cleanly. Behaviour already holds on `main` |

## Previously recorded evidence

- R1: `tests/benchmark/results/baseline.txt` and `after-rules.txt` (2026-12-18); [R1/evidence/r1-benchmark.txt](R1/evidence/r1-benchmark.txt) (team machine, 2026-12-19, UTF-16).
- R3: "Validation and authorship" in [R3/R3.md](R3/R3.md).
- R5: the 2026-12-20 R5 entry in [docs/DEVLOG.md](docs/DEVLOG.md).
- Pre-Phase-2 baseline: [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) (5 Dec 2026).
