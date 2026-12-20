# R3 · Where the code lives

**Team code:** `HWA26-RKBB` · **On `main` since:** `ce735b8` (2026-12-19)

Secure QR record sharing and encryption of stored health data. The design, the demo steps and the recorded validation are in [R3.md](R3.md) (moved here from `docs/R3.md`). The source files stay in their original locations. All paths are relative to the repository root.

## Temporary QR sharing

| Area | Files |
|---|---|
| Share-link logic (token digests, expiry, revocation, view events) | `src/server/share.ts` |
| APIs | `src/app/api/share-links/route.ts`, `src/app/api/share-links/[id]/revoke/route.ts`, `src/app/api/share/route.ts` (token in the POST body), `src/app/api/share/[token]/route.ts` (kept for compatibility) |
| Patient controls | `src/components/temporary-sharing.tsx`, `src/components/share-clock.tsx`, `src/app/(app)/privacy/page.tsx` |
| Doctor reader | `src/app/share/page.tsx`, `src/app/share/[token]/page.tsx`, `src/app/share/reader.tsx`, `src/app/login/page.tsx` (return after sign-in) |
| Data model | `prisma/schema.prisma`, `prisma/migrations/20261219110000_r3_record_sharing/migration.sql` |
| Throttling | `src/server/rate-limit.ts` (`shareView`) |

## Encryption at rest

| Area | Files |
|---|---|
| AES-256-GCM field encryption | `src/server/record-cipher.ts` |
| Prisma client extension that encrypts and decrypts | `src/server/encrypted-client.ts`, `src/server/db.ts` |
| Key and app settings | `.env.example` (`DATA_ENCRYPTION_KEY`, `APP_BASE_URL`, `SHARE_DEMO_MINUTE`), `next.config.mjs` |
| Migrating existing rows | `scripts/encrypt-existing.ts` |
| Local regression and demo helpers | `scripts/r3-local.ps1`, `scripts/r3-prepare.mjs` |

## Tests

| File | Notes |
|---|---|
| `tests/unit/r3-sharing.test.ts` | 3 tests. 2 of them need an isolated `sushra_regression` database. Config: `vitest.r3.config.mts` |
| `e2e/r3-sharing.spec.ts` | Share, sign in, revoke; one-minute server expiry |
