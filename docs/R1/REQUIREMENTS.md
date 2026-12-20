# R1 requirements

**Team code:** `HWA26-RKBB`

## Objective

An ASHA worker should be able to do her most common record-keeping tasks by voice, in the language she speaks. That means English, Telugu or Hindi. The voice path must never put wrong data into a patient's record, so every write is confirmed on screen first.

## Sources

- **Brief:** the team's R1 scope. This covers trilingual commands for opening records, adding visits and setting reminders; speech, intent and slot handling; confirmation before saving; and a workspace of 20+ patients under one login.
- **Repo target:** a threshold that the team wrote into an automated test. These are the benchmark's ≥85% accuracy assertions and the end-to-end latency budget of under 4 s.

## Requirements and acceptance criteria

Status values: **Met** (implemented on `main` and verified by a test run on 2026-12-20), **Partly met** (part of the requirement is not implemented or not verified), **Not met**.

| ID | Requirement | Source | Acceptance criterion | Status |
|---|---|---|---|---|
| R1-01 | Commands in English, Telugu and Hindi | Brief | Every R1 intent is recognised in all three languages, including Telugu and Devanagari digits | **Met** for text input. Live speech not measured (R1-05) |
| R1-02 | Open records by voice | Brief | Open the patient list. Select a patient by list number or by name, which opens that patient's records page | **Partly met.** The patient list and a patient's records page open by voice. A *specific* record inside a patient's page is opened by tapping; "explain it" then works by voice |
| R1-03 | Add a home visit by voice | Brief | BP, weight, blood sugar and notes taken from one sentence, for the active patient, in all three languages | **Met** |
| R1-04 | Set a reminder by voice | Brief | Today, tomorrow or the day after tomorrow at an explicit time (Asia/Kolkata), optionally for the active patient, then shown on the dashboard | **Met.** No SMS or push notification is sent |
| R1-05 | Speech recognition in three languages | Brief | Speech-to-text configured for `en-IN`, `te-IN` and `hi-IN` | **Partly met.** Configured (Browser voice: Web Speech API. Studio voice: Sarvam Saaras, or optional local STT). Recognition quality on real speech was not measured |
| R1-06 | Intent detection | Brief | A deterministic recogniser maps a transcript to an allowed intent. An optional LLM fallback is schema-validated and cannot supply values | **Met** |
| R1-07 | Slot extraction | Brief | Patient number or name, visit values, and reminder date, time and title are extracted, never guessed | **Met** |
| R1-08 | Confirmation before saving | Brief | No write before "Yes"; exactly one write after "Yes"; "No" writes nothing; the saved item is read back before success is reported | **Met** |
| R1-09 | Workspace of 20+ patients from one login | Brief | One ASHA account can list, select and record visits for 20+ consenting patients | **Met** with seeded data: 26 active patients for the demo ASHA account ([ASHA_WORKSPACE.md](ASHA_WORKSPACE.md)) |
| R1-10 | Intent and slot accuracy ≥ 85% | Repo target | Frozen 40-command benchmark meets ≥85% intent accuracy and ≥85% slot accuracy | **Met** for text: 40/40 intent, 60/60 slots |
| R1-11 | Responsiveness | Repo target | Transcript → confirmation card in under 4 s (max of 20 runs) | **Met** in the browser test: median 29–33 ms, max 59 ms (local build; excludes speech-to-text time) |
| R1-12 | Safe access | Brief (implied by "patient records") | Patients without active consent cannot be opened, written to or named in a reminder. Ambiguous names prompt a choice instead of a guess | **Met** |

The requirement-by-requirement map of source files, tests and results is in [EVIDENCE.md](../../EVIDENCE.md).

## Out of scope for R1

- Patients' own voice diary entries. This is the pre-existing health diary, reused by R1 for parsing.
- Doctor clinical notes by voice. These stay on screen only, and the API refuses voice-channel clinical entries from doctors.
- Notifications, offline sync and automatic language detection. See [LIMITATIONS.md](LIMITATIONS.md).
