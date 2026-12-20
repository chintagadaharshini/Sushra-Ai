# R1 testing

**Team code:** `HWA26-RKBB`

Every result on this page comes from a run on **2026-12-20** against `main` at `2eb36ca`. Anything not run is listed under [Not executed](#not-executed).

**Environment:** Linux, Node 22.23, Python 3.13, a fresh local PostgreSQL 16 (throwaway databases), Google Chrome through Playwright 1.65, and a production build (`next build` + `next start`).

Environment notes (no source change was needed for any of these):

- The Prisma engine download host was not reachable from the build sandbox. `npm ci --ignore-scripts` was used, and the client was generated with `prisma generate` and a placeholder schema-engine path. The schema engine is not needed to generate the client. Migrations were applied with the repository's `scripts/apply-migrations-offline.mjs`.
- Since R3 (encryption), the database tests and the app need `DATA_ENCRYPTION_KEY`. A random throwaway key was used.

## 1. Suites with no database

| Suite | Command | Result |
|---|---|---|
| Frozen R1 benchmark + tuning examples | `npx vitest run --config vitest.benchmark.config.mts` | **38/38 pass** (2 files). Intent 40/40, slots 60/60 ([INTENT_BENCHMARK.md](INTENT_BENCHMARK.md)) |
| Isolated regression suite | `npx vitest run --config vitest.isolated.config.mts` | **202/202 pass** (10 files) |

Breakdown of the isolated suite:

| File | Tests | Relevance |
|---|---|---|
| `tests/unit/r1-executor.test.ts` | 22 | **R1.** Selection by number, Telugu digits and name; ambiguous names; visits (zero writes before Yes, exactly one write, read-back, No, partial draft, correction, patient change, implausible values, failed save, doctor refused, warning signs); reminders (confirm, missing time, past time, No); latency |
| `tests/unit/voice-tuning.test.ts` | 34 | **R1.** Routing, visit parsing, reminder date/time in IST, name matching across scripts |
| `tests/benchmark/voice-benchmark.test.ts` | 4 | **R1.** Frozen-set size and the ≥85% thresholds |
| `tests/unit/intents.test.ts` | 58 | Regression: pre-R1 trilingual intents still route correctly |
| `tests/unit/executor.test.ts` | 31 | Regression: pre-R1 executor flows, including the health diary that R1's visit parser reuses |
| `tests/unit/health-diary.test.ts` | 19 | Regression: the shared number and plausibility parser |
| `tests/unit/speech.test.ts` | 6 | Speech adapter error handling |
| `tests/unit/explain.test.ts`, `http-reliability.test.ts`, `r4-access.test.ts` | 5 + 6 + 17 | Other modules covered by this config (not R1) |

Executor-only latency (stubbed API, 20 runs, printed by `r1-executor.test.ts`): **median 0.33 ms, max 0.61 ms**.

## 2. Suites with a database (Vitest)

Command: `npx vitest run` with `TEST_DATABASE_URL` set to an isolated database. The global setup recreates the schema and seeds it.

| Scope | Result |
|---|---|
| R1 and related files run on their own: `reminders.test.ts`, `roles.test.ts`, `security.test.ts`, `access-control.test.ts` | **34/34 pass** |
| `tests/unit/reminders.test.ts` (R1) | 3/3: seeded overdue and upcoming reminders; a reminder may name only a patient the user can see; visible and changeable only by its owner |
| Full default suite | **327/329 pass** (19 of 20 files). The 2 failures are in `tests/unit/r3-sharing.test.ts` (R3, not R1). They stop on purpose with "Requires isolated sushra_regression" and "Local test database required", because they need a separately named regression database |

## 3. Browser end to end (Playwright)

Command, against the app started on an isolated, seeded database:

```bash
BASE_URL=http://localhost:3100 E2E_ISOLATED_DB=1 CHROME_PATH=/usr/bin/google-chrome \
  npx playwright test e2e/r1-asha-voice.spec.ts
```

The spec skips itself unless both variables are set, because it **writes to the database**.

| Test | Result (run 1 / run 2) |
|---|---|
| Select patient 20 and add a visit: zero record POSTs before Yes, exactly one after, and the new record appears in the server-rendered patient page | pass / pass |
| Telugu `విజిట్ బీపీ … బై 99` → **No**: zero POSTs, record list unchanged | pass / pass |
| Revoked patient: page 404, voice-channel visit POST 404, reminder POST 404, "choose patient Meena" → not found; a doctor's voice-channel clinical POST → 403/404 | pass / pass |
| Hindi `सुनीता नाम की मरीज़ चुनो` → "इस नाम के 2 मरीज़ हैं" and stays on the list | pass / pass |
| Reminder: card shows date, time and patient → Yes → reminder visible on the dashboard next to the seeded overdue one | pass / pass |
| Latency, transcript → confirmation card, 20 runs (target < 4 s) | **median 29 ms, max 59 ms** / **median 33 ms, max 59 ms** |

**6/6 passed in both runs.** Earlier project notes listed this spec as "not yet verified". This is its first recorded execution.

The latency figure covers the transcript entering the panel up to the card appearing, on a local production build. It does **not** include speech-to-text time or network latency to a remote server.

## 4. Voice agent (Python)

Command: `cd voice-agent && SV_LOOPBACK_TEST=1 python -m pytest -q tests` (Pipecat 1.17 from `requirements.txt`).

**24/24 pass.** The R1 cases in `tests/test_actions.py`: the health-worker tools are registered; `add_visit` and `set_reminder` pass only the user's words, trimmed to 300 characters, and reject missing or invalid words; `select_patient` accepts exactly one of number or name, with range and type checks.

## 5. Type check and build

| Check | Result |
|---|---|
| `npx tsc --noEmit` | pass (exit 0) |
| `npx next build` | pass |

## Unmerged R1 contributions (tested from a temporary copy, not part of `main`)

| Branch content | Result |
|---|---|
| Studio voice: spoken "yes" cannot confirm a health-diary entry; Saaras STT turn and retry hardening (`d6c9fc0`) | `tests/unit/studio-confirmation.test.ts` 3/3; `voice-agent/tests/test_saaras_stt.py` 47/47. **Conflicts with `main`** in 4 files |
| `test:r1` npm script and an empty-name test for patient matching (`aaed255`, `c7eadf8`) | Merges cleanly. `matchPatients("   ", …)` returns `[]` on `main`, so the added test would pass |

## Not executed

- **Live speech** in any language: there is no microphone in headless Chrome, and there is no recorded-audio test set. See [INTENT_BENCHMARK.md](INTENT_BENCHMARK.md#live-speech-accuracy).
- **Live Sarvam Saaras / Bulbul and Groq calls:** no API keys in the test environment. The Studio tool contract is covered by pytest only.
- **Studio voice loopback browser tests** (`e2e/studio-audio.spec.ts`, opt-in): not run for this documentation pass.
- **A physical phone, a screen reader and the hosted deployment:** not tested for R1.
- **The full Playwright suite** (all specs): only the R1 spec was run.
