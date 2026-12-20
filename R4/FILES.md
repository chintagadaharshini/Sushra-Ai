# R4 · Where the code lives

**Team code:** `HWA26-RKBB`

The source files stay in their original locations. All paths are relative to the repository root.

| Area | Files |
|---|---|
| Role list and labels (`ADMIN`) | `src/lib/domain.ts` |
| Session and sign-in or sign-out | `src/server/session.ts`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/login/page.tsx` |
| Central auth wrapper (401/403, denial audit, rate limits, `withAdmin`) | `src/server/http.ts` |
| Error responses | `src/server/api-error.ts` |
| Rate limits | `src/server/rate-limit.ts` |
| Admin APIs | `src/app/api/admin/audit/route.ts`, `src/app/api/admin/summary/route.ts` |
| Admin console | `src/app/(app)/admin/layout.tsx`, `src/app/(app)/admin/page.tsx`, `src/components/admin/audit-log-table.tsx` |
| Role-based layouts and navigation | `src/app/(app)/(care)/layout.tsx`, `src/app/(app)/(patient)/layout.tsx`, `src/app/(app)/dashboard/page.tsx`, `src/components/app/app-shell.tsx` |
| Action labels in the log | `src/lib/activity.ts` |
| Demo admin account | `prisma/seed.ts` |
| Tests | `tests/unit/r4-access.test.ts` (included in `vitest.isolated.config.mts`) |
