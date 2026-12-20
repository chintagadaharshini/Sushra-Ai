# NFR · Non-functional requirements

**Team code:** `HWA26-RKBB`

**Requirement:** prove the system is fast enough, tested and easy for anyone to run. How each point is met, with measured results: **[PERFORMANCE_AND_TESTS.md](PERFORMANCE_AND_TESTS.md)**.

The table below groups the other non-functional work on `main` under the usual headings, so each one can be found and checked.

| Quality | What exists | Main documentation | Verification status |
|---|---|---|---|
| **Security and privacy** | Consent-scoped access to every record (sharing for 1–12 months, revoke, expiry). Salted password hashing and signed sessions. Aadhaar, OTP and password input is refused. 404 instead of 403 where 403 would reveal that a record exists. Encryption at rest (see R3). Audit log without transcripts | [docs/SECURITY_AND_AI_SAFETY.md](../docs/SECURITY_AND_AI_SAFETY.md), [R3/R3.md](../R3/R3.md) | `security.test.ts`, `access-control.test.ts` and `roles.test.ts` passed on 2026-12-20 |
| **Abuse protection** | Central per-user read and write limits. Sign-in lockout per account and per IP. Limits on uploads and on LLM and speech calls | [R4/R4.md](../R4/R4.md), [docs/SECURITY_AND_AI_SAFETY.md](../docs/SECURITY_AND_AI_SAFETY.md) | `r4-access.test.ts` 17/17 passed on 2026-12-20 |
| **AI and clinical safety** | The LLM may only choose an allowed action. Health values come only from deterministic parsing. Confirmation before every data change. Explanations are grounded in the record's own reference ranges and never diagnose or prescribe. Emergency guidance (108) is given first | [docs/SECURITY_AND_AI_SAFETY.md](../docs/SECURITY_AND_AI_SAFETY.md), [R1/VOICE_WORKFLOW.md](../R1/VOICE_WORKFLOW.md) | `explain.test.ts`, `executor.test.ts` and `r1-executor.test.ts` passed on 2026-12-20 |
| **Reliability** | Cancelled requests are classified (499). Malformed JSON gets a 400. Unexpected failures return safe JSON. Audit events are delivered reliably. Failed or unverified saves are reported honestly | This page and [FILES.md](FILES.md) | `http-reliability.test.ts` 6/6 passed on 2026-12-20. `e2e/audit-delivery.spec.ts` not executed in that run |
| **Performance** | Voice transcript → confirmation card is handled on the client, with no server round trip before the card | [R1/TESTING.md](../R1/TESTING.md) | Browser median 29–33 ms, max 59 ms (20 runs, 2026-12-20). Newer runs, including saving to the database: [PERFORMANCE_AND_TESTS.md](PERFORMANCE_AND_TESTS.md). Speech-to-text time not included |
| **Accessibility and usability** | Three languages on every screen. Read-aloud. 360 px layout. Touch targets of at least 44 px (checked in the diary and trends browser tests). WCAG 2.1 A/AA scan | [R5/R5.md](../R5/R5.md) | Team-recorded on 2026-12-20 (see [docs/DEVLOG.md](../docs/DEVLOG.md)). `r5-i18n.test.ts` passed on 2026-12-20. The browser spec was not re-run |
| **Portability and offline use** | Runs on Render or locally, with one command (`docker compose up` or `npm run up`). Windows offline launcher with local speech-to-text, LLM and text-to-speech providers for the voice agent | [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md) | `npm run up` verified from a clean clone on 2026-12-20. Offline launcher not verified, see `voice-agent/verify_local.py` |
| **Data integrity and recovery** | PostgreSQL with Prisma migrations; Phase 2 migrations are additive. Idempotent workspace seed. Backup and recovery steps | [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md), [R1/ASHA_WORKSPACE.md](../R1/ASHA_WORKSPACE.md) | Seed idempotency checked on 2026-12-20 |
| **Interoperability** | HL7 FHIR R4 Bundle export per record. ABDM provider interface with a stub that refuses safely (no live ABDM connection) | [docs/ABDM_INTEGRATION.md](../docs/ABDM_INTEGRATION.md) | FHIR export is exercised in `e2e/scenarios.spec.ts` (not run in this pass). No live ABDM test is possible |
| **Maintainability and testability** | Pure, unit-testable voice logic. Separate test configs for the benchmark, isolated, reliability, parser and R3 suites | [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md), [docs/TEST_RESULTS.md](../docs/TEST_RESULTS.md) | Typecheck and build passed on 2026-12-20 |

"Passed on 2026-12-20" refers to the verification run on `main` at `2eb36ca`, recorded in [R1/TESTING.md](../R1/TESTING.md). No tests were run while this folder was being organised.

Where the code lives: [FILES.md](FILES.md). Known limits across the project: [docs/KNOWN_LIMITATIONS.md](../docs/KNOWN_LIMITATIONS.md).
