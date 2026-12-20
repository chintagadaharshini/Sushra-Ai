# NFR · Where the code lives

**Team code:** `HWA26-RKBB`

The source files stay in their original locations. All paths are relative to the repository root.

| Quality | Source | Tests |
|---|---|---|
| Security and privacy | `src/server/care.ts` (consent checks), `src/server/patient-access.ts`, `src/server/session.ts`, `src/server/crypto.ts` (password hashing), `src/lib/domain.ts` (`containsSensitive`), `src/server/audit.ts`, `src/server/record-cipher.ts`, `src/server/encrypted-client.ts` | `tests/unit/security.test.ts`, `tests/unit/access-control.test.ts`, `tests/unit/roles.test.ts`, `tests/unit/r3-sharing.test.ts` |
| Abuse protection | `src/server/rate-limit.ts`, `src/server/http.ts` (`withAuth`) | `tests/unit/r4-access.test.ts`, `tests/unit/security.test.ts` |
| AI and clinical safety | `src/lib/explain.ts`, `src/server/llm/index.ts`, `src/lib/voice/executor.ts`, `src/lib/health-diary.ts` (plausibility, warning signs), `voice-agent/prompts.py`, `voice-agent/actions.py` | `tests/unit/explain.test.ts`, `tests/unit/executor.test.ts`, `tests/unit/r1-executor.test.ts`, `tests/unit/health-diary.test.ts`, `voice-agent/tests/test_actions.py` |
| Reliability | `src/server/http.ts` (request reading, 499 for cancelled requests, safe errors), `src/app/api/audit/route.ts`, `src/components/assistant/use-assistant-engine.ts` (audit delivery) | `tests/unit/http-reliability.test.ts` (config `vitest.reliability.config.mts`), `e2e/audit-delivery.spec.ts` |
| One-command setup | `scripts/up.mjs`, `scripts/lib/`, `scripts/render-start.mjs`, `Dockerfile`, `docker/entrypoint.mjs`, `docker-compose.yml`, `voice-agent/Dockerfile` | `.github/workflows/nfr.yml` |
| Automated tests and coverage | `scripts/test.mjs`, `vitest.config.ts`, `tests/setup/` | `tests/integration/main-flow.test.ts`, `tests/unit/` |
| Performance | `src/lib/voice/executor.ts` (client-side, before any save), `scripts/perf.mjs` | `tests/performance/app.ts`, `voice-agent/tests/measure_latency.py`, `tests/unit/r1-executor.test.ts` (latency), `e2e/r1-asha-voice.spec.ts` (latency) |
| Accessibility and usability | See [R5/FILES.md](../R5/FILES.md) | `tests/unit/r5-i18n.test.ts`, `e2e/r5-languages.spec.ts`, `e2e/diary.spec.ts`, `e2e/trends.spec.ts` |
| Portability and offline use | `start-offline.ps1`, `voice-agent/llm_provider.py`, `voice-agent/stt_provider.py`, `voice-agent/tts_provider.py`, `voice-agent/verify_local.py`, `voice-agent/Modelfile`, `scripts/render-start.mjs` | `voice-agent/tests/test_local_stt.py` |
| Data integrity and recovery | `prisma/schema.prisma`, `prisma/migrations/`, `scripts/apply-migrations-offline.mjs`, `prisma/seed.ts`, `prisma/seed-asha-workspace.ts` | `tests/unit/reminders.test.ts`, test setup in `tests/setup/global-setup.ts` |
| Interoperability | `src/lib/fhir.ts`, `src/app/api/records/[id]/fhir/route.ts`, `src/server/abdm/` | `e2e/scenarios.spec.ts`, `tests/unit/access-control.test.ts` (ABDM stub refuses) |
| Maintainability and testability | `vitest.config.ts`, `vitest.isolated.config.mts`, `vitest.benchmark.config.mts`, `vitest.reliability.config.mts`, `vitest.parser.config.mts`, `vitest.r3.config.mts`, `playwright.config.ts`, `tsconfig.json` | — |
