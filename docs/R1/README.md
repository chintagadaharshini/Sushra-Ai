# R1 · Multilingual voice workflow for ASHA workers

**Team code:** `HWA26-RKBB` · **Applies to:** `main` at `2eb36ca` · **Verified:** 2026-12-20

R1 lets an ASHA worker run her daily work by voice in **English, Telugu or Hindi**. She can open her patient list and a patient's records, add a home visit and set a reminder. The app saves nothing until she confirms on a card. One login holds a workspace of **26 consenting patients**: 25 are seeded for R1 and one comes from the base demo data.

## Status at a glance

| Area | Status on `main` | Evidence |
|---|---|---|
| Voice commands in English, Telugu and Hindi | Implemented | [Benchmark](INTENT_BENCHMARK.md), [tests](TESTING.md) |
| Open the patient list and a patient's records | Implemented (a specific record inside a patient is opened by tapping) | [Workflow](VOICE_WORKFLOW.md#1-open-records) |
| Add a home visit by voice | Implemented (ASHA role only) | [Workflow](VOICE_WORKFLOW.md#2-add-a-home-visit) |
| Set a reminder by voice | Implemented (shown on the dashboard, no notifications) | [Workflow](VOICE_WORKFLOW.md#3-set-a-reminder) |
| Intent detection and slot extraction | Implemented, deterministic | [Architecture](ARCHITECTURE.md) |
| Confirmation before every save | Implemented and tested end to end | [Testing](TESTING.md#3-browser-end-to-end-playwright) |
| ASHA workspace with 20+ patients | Seeded: 25 workspace patients + 1 base patient = 26 | [Workspace](ASHA_WORKSPACE.md) |
| Text-command intent accuracy | **40/40 (100%)**; slot accuracy **60/60 (100%)** on the frozen set | [Benchmark](INTENT_BENCHMARK.md) |
| Live-speech accuracy | **Not measured** | [Limitations](LIMITATIONS.md) |

## Documents

| File | Contents |
|---|---|
| [REQUIREMENTS.md](REQUIREMENTS.md) | R1 objectives, numbered requirements and acceptance criteria |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Pipeline, components, source files, APIs and data model |
| [VOICE_WORKFLOW.md](VOICE_WORKFLOW.md) | Supported commands in three languages, and how each flow behaves |
| [INTENT_BENCHMARK.md](INTENT_BENCHMARK.md) | Benchmark method, baseline and verified results |
| [ASHA_WORKSPACE.md](ASHA_WORKSPACE.md) | The seeded 25-patient workspace |
| [TESTING.md](TESTING.md) | Automated tests and what was actually executed |
| [LIMITATIONS.md](LIMITATIONS.md) | Known limitations and pending improvements |
| [../../EVIDENCE.md](../../EVIDENCE.md) | Requirement → implementation → test → result map |

## Verify it yourself

```bash
# No database needed: frozen benchmark and tuning examples (38 tests)
npx vitest run --config vitest.benchmark.config.mts

# No database needed: R1 executor flows plus voice regression suites (202 tests)
npx vitest run --config vitest.isolated.config.mts

# Voice-agent Studio tool validation (24 tests)
cd voice-agent && SV_LOOPBACK_TEST=1 python -m pytest -q tests
```

To run the database and browser checks, see [TESTING.md](TESTING.md).

## Try it

1. Sign in with the seeded demo ASHA account `padma.asha@sushra.in`, password `Sushra@123` (role tab **ASHA worker**). All data is fictional.
2. Open the assistant (**Alt + V**) and say or type `select patient 20`.
3. Say `add visit BP 130 over 85 weight 62 kg sugar 140 notes advised rest`. Check the card, then answer **Yes**.
4. Say `remind me tomorrow at 10 am to check her BP`. Confirm, then open the dashboard to see the reminder.
5. In Telugu: `రోగి నంబర్ 20 ఎంచుకో` → `విజిట్ బీపీ 140 పై 90 నోట్స్ తలనొప్పి ఉంది`. In Hindi: `मरीज़ नंबर 12 चुनो` → `कल सुबह 10 बजे बीपी जांच की याद दिलाना`.

AI-assistance disclosure for this work: see [docs/DEVLOG.md](../DEVLOG.md).
