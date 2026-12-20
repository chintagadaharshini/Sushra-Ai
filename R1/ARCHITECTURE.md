# R1 architecture

**Team code:** `HWA26-RKBB`

R1 extends the existing voice assistant. It does not add a separate one. Browser voice and Studio voice both end in the same client-side **executor**, which owns validation, confirmation, saving and verification.

## Pipeline

```mermaid
flowchart LR
    subgraph Capture["Speech → text"]
        WS["Browser voice<br/>Web Speech API<br/>en-IN · te-IN · hi-IN"]
        ST["Studio voice (optional)<br/>Pipecat + Sarvam Saaras STT<br/>Groq LLM picks a tool"]
    end
    WS -->|transcript| R
    ST -->|"add_visit / set_reminder:<br/>user's own words"| E
    ST -->|"select_patient:<br/>number or name"| E
    R["Recogniser<br/>src/lib/voice/intents.ts"] -->|intent + params| E
    E["Executor<br/>src/lib/voice/executor.ts"] --> P["Slot parsers<br/>visit.ts · reminders.ts · names.ts"]
    P --> C{"Confirmation card<br/>Yes / No"}
    C -->|No| X["Nothing saved"]
    C -->|Yes| A["POST to API<br/>(consent-checked)"]
    A --> V["Read back by id<br/>(verify)"] --> S["Spoken + on-screen result"]
```

The order of steps is fixed: **speech → intent → slots → validation → confirmation → write → verification → reply**.

## Components and source files

| Responsibility | File | Notes |
|---|---|---|
| Intent catalogue and recogniser | `src/lib/voice/intents.ts` | Adds `SELECT_PATIENT`, `ADD_VISIT` and `SET_REMINDER` to the existing intents. Pure functions; the trilingual lexicon matches English on word boundaries and Indic terms as substrings |
| Visit slot parser | `src/lib/voice/visit.ts` | BP, weight, sugar and notes from one sentence. Reuses the health-diary number parser and its plausibility rules (`src/lib/health-diary.ts`). Notes are taken only after a "notes" cue, verbatim |
| Reminder slot parser and schemas | `src/lib/reminders.ts` | Today, tomorrow or the day after tomorrow, plus explicit time, resolved in Asia/Kolkata with an injected clock. Zod schemas are shared by the client and the server |
| Spoken-name matching | `src/lib/voice/names.ts` | Telugu, Devanagari and Latin names are compared as phonetic consonant skeletons. Returns every match; the caller selects only when exactly one matches |
| Executor (flows, confirmation, save, verify) | `src/lib/voice/executor.ts` | `selectPatient`, `proposeVisit`/`saveVisit`, `proposeReminder`/`saveReminder`. Clears the pending action *before* saving, so a repeated "yes" cannot save twice |
| Conversation state | `src/lib/voice/store.ts` | `activePatient`, `visitDraft`, `reminderDraft`, `pending` (confirm or choose) |
| Replies in three languages | `src/lib/voice/responses.ts` | Every R1 prompt, confirmation and result string in en/te/hi |
| Browser wiring and API adapters | `src/components/assistant/use-assistant-engine.ts` | `listPatients`, `saveVisit`, `saveReminder` and `verifySaved` are implemented as authenticated `fetch` calls marked as the voice channel |
| Patient context from the page | `src/app/(app)/(care)/patients/voice-context.tsx` | Opening a patient page makes that patient the active patient. Drafts for anyone else are dropped |
| ASHA quick commands | `src/components/assistant/voice-assistant.tsx` | ASHA-specific suggestion chips in three languages |
| Dashboard reminders | `src/components/care/reminders-card.tsx`, `reminder-done-button.tsx` | Shown on the ASHA and doctor dashboards; overdue reminders first |
| Reminder service | `src/server/reminders.ts` | Owner-scoped queries; a patient can be named only while the user can view that patient |
| Studio voice tools | `voice-agent/actions.py`, `voice-agent/prompts.py` | `add_visit`, `set_reminder`, `select_patient` tool specs and argument validation |
| Workspace seed | `prisma/seed-asha-workspace.ts` | See [ASHA_WORKSPACE.md](ASHA_WORKSPACE.md) |

## APIs used by R1

All routes require a signed-in session. Voice requests carry the header `x-sv-channel: VOICE`, which is recorded in the audit log.

| Method and route | Used for | Authorization |
|---|---|---|
| `GET /api/care/patients` | Numbered patient list for selection by number or name | `DOCTOR`, `ASHA`. Only patients with an active `CARE_ACCESS` consent |
| `POST /api/care/patients/[id]/records` | Save a confirmed home visit (`kind: "HOME_VISIT"`, validated by `ashaVisitSchema`) | Active consent required (404 otherwise). Voice-channel writes are accepted from `ASHA` only (403 `HUMAN_REQUIRED` for others) |
| `GET /api/records/[id]` | Read back a saved visit before reporting success | Record must be visible to the user |
| `GET /api/reminders` | List the user's reminders (default `PENDING`) | Owner only |
| `POST /api/reminders` | Save a confirmed reminder (`title`, `dueAt` with offset, optional `patientId`) | Owner. `patientId` must be a patient the user can view (404 otherwise, with no existence oracle) |
| `GET /api/reminders/[id]` | Read back a saved reminder | Owner only |
| `PATCH /api/reminders/[id]` | Mark a reminder `DONE` or `CANCELLED` | Owner only |
| `POST /api/assistant/interpret` | Optional LLM fallback for utterances the recogniser cannot map | Rate-limited. Its output is schema-validated, and `ADD_VISIT` or `SET_REMINDER` proposals are re-parsed from the user's own words |

## Data model

R1 adds one table through an additive migration (`prisma/migrations/20261218000000_reminders/migration.sql`). No existing table is changed.

| `Reminder` column | Meaning |
|---|---|
| `ownerUserId` | The user who set it. Cascade delete with the user |
| `patientId` | Optional patient. Set to null if the patient profile is deleted |
| `title` | Copied from the spoken words (≤120 characters) |
| `dueAt` | Absolute instant, entered and shown in Asia/Kolkata |
| `status` | `PENDING`, `DONE` or `CANCELLED` |
| `channel` | `UI` or `VOICE` |
| `completedAt`, `createdAt`, `updatedAt` | Timestamps |

Home visits use the existing `HealthRecord` table (`recordType: HOME_VISIT`, `source: ASHA_ENTERED`).

## Audit events

`VOICE_SELECT_PATIENT`, `VOICE_HOME_VISIT` (SUCCESS / DENIED / FAILED), `VOICE_REMINDER` (SUCCESS / FAILED), `REMINDER_CREATED`, `REMINDER_DONE`, `REMINDER_CANCELLED`. Transcripts are not stored in the audit log.

## Safety properties in the design

- **Values come only from the user's words.** The LLM paths (browser fallback and Studio voice) can choose a tool or an intent, but visit values and reminder times are always re-parsed deterministically from the transcript. Studio's generic `intent` action rejects `ADD_VISIT` and `SET_REMINDER`.
- **Drafts are bound to one patient.** If the active patient changes, a visit draft or pending confirmation for the previous patient is discarded. `saveVisit` also refuses if the patient changed after the card was shown.
- **No guessing.** A name with several matches produces a numbered choice (up to 5). More than 5 matches asks for the list number. No match selects nobody.
- **Honest failure.** A failed or unverified save is reported as failed.
