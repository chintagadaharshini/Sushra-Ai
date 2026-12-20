# R1 intent and slot benchmark

**Team code:** `HWA26-RKBB`

> **Scope of the numbers on this page:** they measure **text-command** accuracy. The input is a written transcript, as speech-to-text would deliver it. They do **not** measure live-speech accuracy, which also depends on the speech-to-text engine, the microphone, noise and accent. Live-speech accuracy has **not been measured**.

## Method

| Item | Detail |
|---|---|
| Evaluation set | `tests/benchmark/eval-commands.ts`: 40 commands (14 English, 13 Telugu, 13 Hindi), all with fictional names |
| Freezing | Committed in `78b1299` (2026-12-18), *before* any R1 rule change. Verified unchanged since: `git diff 78b1299 main -- tests/benchmark/eval-commands.ts tests/benchmark/voice-benchmark.test.ts` is empty |
| Separation from tuning | Rules were tuned only against different sentences in `tests/unit/voice-tuning.test.ts` |
| Context | ASHA worker on her patient list (`role: "ASHA"`, `hasVisiblePatients: true`) |
| Clock | Fixed at 2026-12-18 08:00 Asia/Kolkata, so day words resolve deterministically |
| Unit under test | `recognize()` for the intent; `parseVisit()` and `parseReminderText()` for the slots. Patient-name slots are checked as a case-insensitive substring of the extracted query |
| Metrics | Intent accuracy (exact intent type), per language and overall. Slot accuracy (each expected slot counted separately) |
| Pass threshold | ≥ 85% overall intent accuracy and ≥ 85% overall slot accuracy (asserted by the test) |
| Runner | `tests/benchmark/voice-benchmark.test.ts`, config `vitest.benchmark.config.mts`. Pure functions: no database, no network |

### Composition

| Expected intent | en | te | hi | Total |
|---|---|---|---|---|
| `OPEN_PATIENTS` | 1 | 1 | 1 | 3 |
| `OPEN_HEALTH_RECORDS` | 1 | 1 | 1 | 3 |
| `SELECT_PATIENT` | 3 | 2 | 3 | 8 |
| `ADD_VISIT` | 4 | 4 | 3 | 11 |
| `SET_REMINDER` | 3 | 3 | 3 | 9 |
| `UNKNOWN` (out-of-scope: weather, music) | 2 | 2 | 2 | 6 |
| **Total** | **14** | **13** | **13** | **40** |

There are 60 expected slots in total (22 en, 19 te, 19 hi): patient number or name, systolic, diastolic, weight, glucose, presence of notes, day offset, time, and presence of a title.

## Results

### Baseline (before R1 rules), recorded 2026-12-18

Source: `tests/benchmark/results/baseline.txt` (committed in `78b1299`).

| Lang | Intent | Slots |
|---|---|---|
| en | 4/14 (28.6%) | 0/22 (0.0%) |
| te | 4/13 (30.8%) | 0/19 (0.0%) |
| hi | 4/13 (30.8%) | 0/19 (0.0%) |
| **All** | **12/40 (30.0%)** | **0/60 (0.0%)** |

### After R1 rules: re-run and verified on 2026-12-20

Command: `npx vitest run --config vitest.benchmark.config.mts` on `main` at `2eb36ca`. Result: 2 test files, 38/38 tests passed. The output matches `tests/benchmark/results/after-rules.txt` exactly.

| Lang | Intent | Slots |
|---|---|---|
| en | 14/14 (100.0%) | 22/22 (100.0%) |
| te | 13/13 (100.0%) | 19/19 (100.0%) |
| hi | 13/13 (100.0%) | 19/19 (100.0%) |
| **All** | **40/40 (100.0%)** | **60/60 (100.0%)** |

The same result was recorded on a team machine on 2026-12-19 ([`evidence/r1-benchmark.txt`](evidence/r1-benchmark.txt), UTF-16 console capture).

## How to read the 100%

- **Small sample.** With 40/40 correct, the "rule of three" gives an approximate 95% lower bound of about **92.5%** for intent accuracy on commands *like these*. With 13 per language, the per-language lower bound is about 77%.
- **Same authors.** The same people wrote the evaluation set and the rules. The set was frozen first, but the result is probably optimistic for new phrasings. The development log records that the tuning examples scored **31/34 on their first run**, before fixes. That figure was recorded, not re-run here, and is a fairer guide to unseen sentences.
- **Text only.** Transcription errors from real speech-to-text (wrong digits, split or merged Telugu words, English words written in Indic script) are not represented.
- **Recogniser only.** The benchmark does not run the executor or the API. Those are covered by the executor and browser tests ([TESTING.md](TESTING.md)).

## Live-speech accuracy

**Not measured.** No recorded-audio evaluation set exists in the repository. The local STT test (`voice-agent/tests/test_local_stt.py`) mocks the decoder, and headless Chrome has no speech service. A proposed method is in [LIMITATIONS.md](LIMITATIONS.md#pending-improvements).

## Reproduce

```bash
npm ci
npx vitest run --config vitest.benchmark.config.mts
# The report is printed and written to tests/benchmark/results/latest.txt (git-ignored).
# BENCH_LABEL=<name> writes tests/benchmark/results/<name>.txt instead.
```
