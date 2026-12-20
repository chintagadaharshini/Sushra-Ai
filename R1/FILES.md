# R1 · Where the code lives

**Team code:** `HWA26-RKBB`

The source files stay in their original locations, so imports and builds are unchanged. This page points to them. All paths are relative to the repository root.

## 1. Multilingual voice commands (English, Telugu, Hindi)

| Kind | Files |
|---|---|
| Source | `src/lib/voice/intents.ts` (trilingual lexicon), `src/lib/voice/responses.ts` (replies in en/te/hi), `src/lib/health-diary.ts` (`normalizeDiary`: Telugu and Devanagari digits), `src/lib/voice/speech.ts` (Web Speech API, `en-IN`/`te-IN`/`hi-IN`), `src/components/assistant/use-studio-voice.ts`, `src/components/assistant/voice-assistant.tsx` (ASHA quick commands), `voice-agent/bot.py`, `voice-agent/stt_provider.py`, `voice-agent/prompts.py` |
| Tests | `tests/benchmark/eval-commands.ts`, `tests/benchmark/voice-benchmark.test.ts`, `tests/unit/voice-tuning.test.ts`, `tests/unit/speech.test.ts` |

## 2. Open patient records

| Kind | Files |
|---|---|
| Source | `src/lib/voice/intents.ts` (`OPEN_PATIENTS`, `OPEN_HEALTH_RECORDS`, `SELECT_PATIENT`, `parsePatientSelection`), `src/lib/voice/executor.ts` (`executeCareIntent`, `selectPatient`, `activatePatient`), `src/lib/voice/names.ts` (name matching across scripts), `src/app/api/care/patients/route.ts`, `src/server/care.ts` (`listCarePatients`), `src/app/(app)/(care)/patients/page.tsx`, `src/app/(app)/(care)/patients/[id]/page.tsx`, `src/app/(app)/(care)/patients/voice-context.tsx` |
| Tests | `tests/unit/r1-executor.test.ts` (`SELECT_PATIENT`), `tests/unit/voice-tuning.test.ts` (name matching), `e2e/r1-asha-voice.spec.ts` |

## 3. Add patient visits

| Kind | Files |
|---|---|
| Source | `src/lib/voice/visit.ts`, `src/lib/voice/executor.ts` (`proposeVisit`, `saveVisit`), `src/app/api/care/patients/[id]/records/route.ts`, `src/lib/domain.ts` (`ashaVisitSchema`), `voice-agent/actions.py` (`add_visit`) |
| Tests | `tests/unit/r1-executor.test.ts` (`ADD_VISIT`), `tests/unit/voice-tuning.test.ts` (visit parsing), `e2e/r1-asha-voice.spec.ts`, `voice-agent/tests/test_actions.py` |

## 4. Set reminders

| Kind | Files |
|---|---|
| Source | `src/lib/reminders.ts`, `src/lib/voice/executor.ts` (`proposeReminder`, `saveReminder`), `src/app/api/reminders/route.ts`, `src/app/api/reminders/[id]/route.ts`, `src/server/reminders.ts`, `src/components/care/reminders-card.tsx`, `src/components/care/reminder-done-button.tsx`, `prisma/schema.prisma` (`Reminder`), `prisma/migrations/20261218000000_reminders/migration.sql`, `voice-agent/actions.py` (`set_reminder`) |
| Tests | `tests/unit/r1-executor.test.ts` (`SET_REMINDER`), `tests/unit/voice-tuning.test.ts` (date and time in IST), `tests/unit/reminders.test.ts`, `e2e/r1-asha-voice.spec.ts` |

## 5. Intent detection and slot extraction

| Kind | Files |
|---|---|
| Source | `src/lib/voice/intents.ts` (`recognize`, `intentSchema`), `src/lib/voice/visit.ts` (`parseVisit`), `src/lib/reminders.ts` (`parseReminderText`), `src/lib/voice/names.ts` (`matchPatients`), `src/app/api/assistant/interpret/route.ts` (optional LLM fallback, schema-validated) |
| Tests | `tests/benchmark/voice-benchmark.test.ts` (frozen 40-command set), `tests/unit/intents.test.ts`, `tests/unit/voice-tuning.test.ts` |
| Results | `tests/benchmark/results/baseline.txt`, `tests/benchmark/results/after-rules.txt`, [evidence/r1-benchmark.txt](evidence/r1-benchmark.txt) |

## 6. Confirmation before saving

| Kind | Files |
|---|---|
| Source | `src/lib/voice/executor.ts` (`handleUtterance`: the pending action is cleared before saving; saved items are read back), `src/lib/voice/store.ts` (`pending`, `visitDraft`, `reminderDraft`), `src/components/assistant/voice-assistant.tsx` (confirmation card), `src/components/assistant/use-assistant-engine.ts` (`saveVisit`, `saveReminder`, `verifySaved`) |
| Tests | `tests/unit/r1-executor.test.ts`, `e2e/r1-asha-voice.spec.ts` |

## 7. ASHA workspace with 20+ patients

| Kind | Files |
|---|---|
| Source | `prisma/seed-asha-workspace.ts` (25 fictional patients, run from `prisma/seed.ts`), `src/server/care.ts` (list numbering), `src/components/dashboards/asha-dashboard.tsx` |
| Tests | `tests/unit/reminders.test.ts` (seeded reminders), `e2e/r1-asha-voice.spec.ts` (patient #20, revoked patient) |

Details on each feature: [VOICE_WORKFLOW.md](VOICE_WORKFLOW.md), [ARCHITECTURE.md](ARCHITECTURE.md), [ASHA_WORKSPACE.md](ASHA_WORKSPACE.md).
