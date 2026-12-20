# NFR · Performance, automated tests and one-command setup

**Team code:** `HWA26-RKBB`

Measured on 2026-12-20 in a clean clone on a Windows 11 laptop with little free memory.

| Done when | How | Result |
|---|---|---|
| 1. Voice action under 4 seconds | `npm run perf` | ✅ Median 43 ms, slowest 519 ms (90 voice actions). Real speech not timed, see below |
| 2. Tests cover the code (≥ 60%) and run with one command | `npm test` | ✅ 342 of 342 tests pass. Statements 78.9%, branches 69.9% |
| 3. An end-to-end or integration test walks through the main flow | `tests/integration/main-flow.test.ts` | ✅ 13/13 |
| 4. One-command setup and a README | `npm run up` or `docker compose up` | ✅ `npm run up`. ⬜ Docker files written but not run yet |

## 1. Performance

`npm run perf` starts the production build on its own throw-away database, signs in as the demo ASHA worker and patient, and gives the same commands in English, Hindi and Telugu, five times each. It uses the app's real voice engine and real HTTP calls, and it stops with an error if an action does not actually work.

**A voice action is timed from the recognised words to the finished action.** For a save, that includes the database write and reading the record back.

| Voice action | Median (en / hi / te) | Slowest |
|---|---|---|
| Choose patient 20 | 39 / 59 / 35 ms | 319 ms |
| Home-visit confirmation card | 2 / 3 / 2 ms | 45 ms |
| Visit saved and checked after "Yes" | 75 / 83 / 67 ms | 519 ms |
| Reminder confirmation card | 2 / 2 / 2 ms | 79 ms |
| Reminder saved and checked after "Yes" | 61 / 59 / 63 ms | 202 ms |
| Open the latest report | 55 / 43 / 39 ms | 110 ms |

API reads (records, trends, timeline, reminders; 20 runs each): median 25–43 ms, slowest 639 ms.

In a real Chrome window, typed command to visible confirmation card: median 130 ms, slowest 281 ms (20 runs, `e2e/r1-asha-voice.spec.ts`).

**Not included: turning speech into text.** In Browser voice the browser's own speech service does this. For Studio voice, `npm run perf -- --speech` speaks real commands and times from the end of the words to the action. It could not be measured on 2026-12-20 because the Sarvam account had no credits (HTTP 402). These numbers also do not include the internet delay to the hosted site.

## 2. Automated tests

`npm test` starts a test database, runs every unit and integration test and measures coverage of `src/server`, `src/lib` and `src/app/api`, including files that no test loads. The translation table is left out because it has no logic. The command fails below 60% for statements, branches, functions or lines.

| | Covered |
|---|---|
| Statements | 78.9% |
| Branches | 69.9% |
| Functions | 79.4% |
| Lines | 82.3% |

The screens (`.tsx`) are not in this number. They are checked by the Playwright tests in `e2e/`: 21 passed and 1 was skipped on 2026-12-20 (`r1-asha-voice`, `r3-sharing`, `scenarios`) against the clean-clone app.

The two R3 tests that used to need a special database now run with everything else. Tests refuse to run on a database whose name does not end in `_test`, because they wipe it.

## 3. Main user flow

`tests/integration/main-flow.test.ts` calls the real API code with real sessions on a real PostgreSQL:

1. A new patient registers
2. Uploads a PDF lab report, checks the values, saves them
3. Reads the explanation in Telugu, the trend and the timeline
4. Opens the report with a Telugu voice command
5. Shares it by QR link; a doctor opens it, nobody else can
6. Gives a doctor and an ASHA worker access
7. The doctor prescribes and asks for a follow-up
8. The ASHA worker records a home visit and a reminder
9. The patient reports the follow-up done, the doctor confirms
10. The patient takes back the link and the access; both stop at once
11. The administrator sees the audit log, without health data

It found a real fault, now fixed: an uploaded blood count that also had a sugar value was filed as a diabetes report, so "show my latest blood test" did not find it.

## 4. One-command setup

| | `npm run up` | `docker compose up` |
|---|---|---|
| Needs | Node.js 20+ | Docker |
| Database | Own PostgreSQL 16 in `.local/`, port 55433 | `postgres:16-alpine` container |
| Secrets | Created in `.env` | Created in a Docker volume |
| Checked | Clean clone to running app: 6 min 17 s. Second start: 47 s, data kept | **Not run:** Docker is not installed on the development laptop |

`.github/workflows/nfr.yml` runs the tests, the performance check and `docker compose up` on a clean Linux machine after each push to `main`. Its first run will be the first real test of the Docker files.

## Demo

```powershell
npm run up      # 1. from a fresh clone, then open http://localhost:3000
npm run perf    # 2. ends with PASS and the slowest voice action
npm test        # 3. ends with the coverage summary
```

Run `npm run perf` and `npm test` once before the demo, so the downloads and the build are done.
