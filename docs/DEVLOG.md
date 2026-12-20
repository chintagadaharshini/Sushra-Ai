# Sushra AI: development log (HackWithAditya Phase 2)

What actually happened, in order. Every number is from a real run. If something hasn't been run, it says so.

## AI-assistance disclosure

- Work on the `phase2/r1-voice` branch was done with help from **Claude Code** (Anthropic's AI coding assistant, model Claude Opus 5.5).
- What Claude Code did:
  - wrote code, tests and docs
  - ran the type checker, tests and builds
  - drafted commit messages
- What the team did:
  - set the scope and the engineering rules
  - reviewed the changes
  - (from 2026-12-19) made the commits themselves, except those listed under "R3 authorship and commit correction" below
- Commits written with Claude Code's help end with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- The voice agent's Studio tools (`voice-agent/actions.py`, `prompts.py`, `tests/test_actions.py`) were written by a Claude Code subagent. The main session then reviewed them and re-ran their tests.
- Inside the app, the LLM can only *classify* a spoken command into an allowed intent. Medical values always come from deterministic parsing of the user's own words, and nothing is saved until the user confirms.

## Baseline

- Frozen pre-hackathon tag: `sushra-prehack-20261215` (`0b35749`). It has not been changed.
- `phase2/r1-voice` was branched from that tag. The team's theme commit (`3149675`, by CHINTAGADA HARSHINI) was cherry-picked onto it, keeping her as the author.

## 2026-12-18: R1, first pass (8 commits, made with Claude Code)

| Commit | What |
|---|---|
| `78b1299` | Frozen 40-command benchmark (14 en, 13 te, 13 hi) and a baseline taken **before** any rule changes |
| `07b3c68` | Recognizes the multilingual `SELECT_PATIENT`, `ADD_VISIT` and `SET_REMINDER` commands; parses visit values, reminder date/time (Asia/Kolkata) and patient names across scripts |
| `968c410` | New `Reminder` table (additive migration only) and authorized GET/POST/PATCH reminder APIs |
| `6978fab` | One shared executor handles voice visits, patient selection and reminders, all behind a confirmation step |
| `6884da8` | Studio voice-agent tools: `add_visit`, `set_reminder`, `select_patient` |
| `4a083ef` | 25-patient ASHA workspace seed (only adds data), reminders on the dashboards, R1 Playwright spec |
| `8020575` | DB-backed tests for reminder ownership and patient authorization |

### Results measured on 2026-12-18

| Check | Result |
|---|---|
| Benchmark baseline: command recognized correctly | 12/40 (30.0%): en 28.6%, te 30.8%, hi 30.8% |
| Benchmark baseline: values correct | 0/60 (0.0%) |
| Benchmark after the rules: command / values | 40/40 / 60/60 |
| Tuning examples (kept separate from the benchmark) | 31/34 on first run, 38/38 after fixes |
| Isolated test suite (no database needed) | 185/185 |
| `tsc --noEmit`, `next build` | pass |
| Voice-agent `pytest` | 24 passed |
| Executor-only latency, fake API calls, 20 runs | median 0.74 ms, max 1.81 ms |

**Caveat:** the same author wrote both the benchmark and the rules, so the 100% is probably optimistic. The first-run tuning score (31/34) is a fairer guide to how it handles new phrasings.

### Not yet verified

- The DB-backed Vitest suite (`roles.test.ts`, `reminders.test.ts`, `security.test.ts`). It needs an isolated `TEST_DATABASE_URL`.
- The Playwright R1 spec, and transcript-to-confirmation latency measured end to end.
- The reminder migration and workspace seed, run against a real Postgres database.

## 2026-12-19: Workflow change

- From now on the team reviews and commits every change. Claude Code stops after each small milestone and hands over the exact `git add` command and a commit message.

## 2026-12-19: R3 authorship and commit correction

- The R3 work (secure QR record sharing and encryption) was done by **codegen2346**, with AI assistance.
- Its commit, `ce735b8`, shows `chintagadaharshini` as the author because this project's Git identity was set to that account on codegen2346's computer. The history has been left as it is, and the identity is now corrected for future commits.
- Claude Code made and pushed `ce735b8` and this correction at the team's request. These are exceptions to the workflow above.

## 2026-12-20: R5 Telugu and Hindi, voice output, small phones

- Claude Code wrote the R5 code, translations and tests at the team's request, and committed and pushed them from codegen2346's computer. See [R5.md](../R5/R5.md).
- **The Hindi and Telugu text has not been reviewed by a native speaker yet.**

| Check (local, 2026-12-20) | Result |
|---|---|
| Every screen of every role, three languages, 360 px: no sideways scrolling, no untranslated interface text, axe WCAG 2.1 A/AA | pass |
| Lighthouse accessibility, 7 screens in each of 3 languages | 100 on all 21 |
| Vitest | 327 of 329; the other 2 are R3 tests that need the separate `sushra_regression` database |

- Found while testing: in Hindi and Telugu the assistant closed when its text box was tapped. Fixed, with a test.
- Not tested: a physical phone, a screen reader.

## 2026-12-20: NFR performance, automated tests and one-command setup

- Claude Code wrote this work at the team's request, on codegen2346's computer. Results and limits: [NFR/PERFORMANCE_AND_TESTS.md](../NFR/PERFORMANCE_AND_TESTS.md).
- Two small changes to the app: a blood count with a sugar value is filed as a blood test, and QR links can be made with a production build on `http://localhost`.
- Not tested: the Docker files (no Docker on the laptop) and real speech timing (the Sarvam account had no credits).
