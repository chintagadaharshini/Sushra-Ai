# Sushra AI — architecture (2.0 pre-hackathon baseline)

One Next.js application (UI + API) on PostgreSQL, plus one Python voice agent. No microservices beyond that.

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js pages<br/>patient · doctor · ASHA"]
    BV["Browser voice<br/>Web Speech STT → deterministic intents"]
    SV["Studio voice client<br/>Pipecat JS · WebSocket"]
    EX["Guarded executor<br/>validate → confirm → execute → verify"]
  end
  subgraph WebApp["Next.js server (Render web service)"]
    API["API routes<br/>withAuth · withPatient · Zod · rate limits"]
    CARE["Access rules<br/>ownership · active consent"]
    DIARY["Health diary · timeline · trends"]
    TASKS["Care tasks & referrals<br/>state machine + events"]
    UPL["Report upload<br/>sniff · hash · unpdf / OCR · draft"]
    LLM["Optional LLM (Anthropic)<br/>intent proposal · lab-values wording"]
  end
  DB[("PostgreSQL<br/>Prisma 7 + adapter-pg")]
  subgraph Agent["Voice agent (Render web service, Python)"]
    PC["Pipecat pipeline<br/>Sarvam Saaras STT → Groq LLM (tools) → Sarvam Bulbul TTS"]
  end
  UI --> API
  BV --> EX
  SV <-->|"wss /ws (HMAC token)"| PC
  PC -->|"tool call → RTVI action"| EX
  EX --> API
  API --> CARE --> DB
  API --> DIARY --> DB
  API --> TASKS --> DB
  API --> UPL --> DB
  API -.consent-gated.-> LLM
  API -->|"/tts, /health (shared secret)"| PC
```

## Request path and trust boundaries

1. **Every API route** goes through `withAuth`/`withPatient` (`src/server/http.ts`): signed session cookie, role check, Zod parsing, and errors mapped to safe JSON (no stack traces or health data in logs).
2. **Patient data access** goes through one rule (`src/server/care.ts`):
   - Patients can access their own profile only.
   - A doctor or ASHA worker can access a patient only while that patient's `CARE_ACCESS` consent to them is **active**, meaning `GRANTED` and not expired (`activeConsentWhere()`).
   - Without access, the API returns 404, so it doesn't reveal whether a patient exists.
3. **Voice never has more power than the screen.** Typed commands, browser speech and Studio voice all end in the same executor (`src/lib/voice/executor.ts`):
   - Changes need an on-screen or spoken "yes".
   - Consent, clinical notes, care tasks, report confirmation and appointment submission are **human-only**: the APIs reject the `x-sv-channel: VOICE` header.
   - The LLM can only *propose* an intent from a Zod whitelist. It can never create health-diary values.
4. **Uploaded documents are untrusted:**
   - They're identified by magic bytes, size-capped, and re-encoded (images).
   - Their text is parsed deterministically, never sent to an LLM, and never rendered as HTML.
   - The original file is served with `nosniff` and a `sandbox` CSP.

## Modules

| Module | Code | Data |
|---|---|---|
| Auth & roles | `src/app/api/auth/*`, `src/server/{session,crypto,rate-limit}.ts` | `User`, `PatientProfile`, `DoctorProfile`, `AshaProfile` (`verificationStatus`) |
| Consent | `src/app/api/consents`, `src/server/care.ts` | `ConsentRecord` |
| Records, explanations, FHIR | `src/app/api/records/*`, `src/lib/explain.ts`, `src/lib/fhir.ts` | `HealthRecord`, `LabResult` (`sourceText`) |
| Health diary, timeline, trends | `src/lib/health-diary.ts`, `src/server/health-timeline.ts`, `/api/{diary,timeline,trends}` | `HealthMeasurement`, `SymptomEntry` |
| Care tasks & referrals | `src/lib/care-tasks.ts` (state machine), `src/server/care-tasks.ts`, `/api/tasks*` | `CareTask`, `CareTaskEvent` |
| Report upload | `src/lib/report-extract.ts`, `src/server/report-upload.ts`, `/api/reports*` | `ReportUpload` (original bytes, SHA-256, draft) |
| Voice (browser) | `src/lib/voice/*`, `src/components/assistant/*` | — |
| Voice (Studio) | `voice-agent/{server,bot,actions,prompts,transports}.py` | — (no transcripts stored) |
| Audit | `src/server/audit.ts` | `AuditEvent` (action names only) |

## Scalability notes

- **Indexes:** `[patientId, recordDate]`, `[patientId, kind, measuredAt]`, `[patientId, notedAt]`, `[patientId, status]`, `[assignedToUserId, status]`, `[createdByUserId, status]`, `[userId, createdAt]`, and `@@unique([patientId, sha256])`.
- **Bounded lists:** timeline and trends are capped at 200/500 items, task lists at 200, the directory at 200. Cursor pagination is the next step for large populations.
- **Rate limits** live in process memory, which suits the single Render instance. With several instances, move them to a shared store (Redis).
- **OCR** runs in-process, one worker per upload. At scale, move it to a background job queue.
- **Replaceable AI providers:** speech is behind `SpeechRecognizerAdapter`/`SpeechSynthAdapter` (browser) and Pipecat services (Studio); the LLM is behind `src/server/llm`; ABDM is behind `HealthDataProvider` (local / sandbox stub).
