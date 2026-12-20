# ASHA workspace (seeded)

**Team code:** `HWA26-RKBB`

R1 requires one ASHA login to handle 20 or more patients. The repository provides this as **seed data** for the fictional demo ASHA account (`padma.asha@sushra.in`, user id `demo-asha-padma`). Every person, village, ID and reading in it is fictional.

## What the seed creates

Source: `prisma/seed-asha-workspace.ts`. It runs automatically at the end of `prisma/seed.ts`, or on its own (see below).

| Item | Count | Details |
|---|---|---|
| Workspace patients | **25** | Patient accounts `ws-padma-user-01…25`, profiles `ws-padma-pat-01…25`. Villages near Vijayawada. Preferred language Telugu. Registered by the ASHA account |
| Care-access consents | **25** | `CARE_ACCESS`, status `GRANTED`, expiring 365 days after seeding. Same consent shape as assisted registration |
| Patient from the base seed | 1 | The base demo patient already shares with this ASHA account, so she is list **#1** |
| **Active patients for the ASHA login** | **26** | 1 base patient + 25 workspace patients |
| Revoked patient | 1 | `ws-padma-pat-26`, consent `REVOKED`. Must never be visible, writable or nameable in a reminder |
| Historical home visits | 8 | `ws-padma-visit-1…8`, 3 to 40 days before seeding, with BP, weight, sugar and notes |
| Reminders | 2 | One overdue (2 days before seeding), one upcoming (2 days after) |

### Deliberate name collisions

Two patients are named *Sunita* (Sunita Rao Pilla, Sunita Reddy Bandi), and several names contain *Lakshmi*. These test the "ask, never guess" rule. The browser test checks that `सुनीता नाम की मरीज़ चुनो` produces a choice of 2 instead of selecting one.

### List numbers

`GET /api/care/patients` numbers patients by the order their consent was created (oldest first). The workspace is seeded sequentially, so **workspace patient *k* is list number *k + 1***. For example, `select patient 20` opens `ws-padma-pat-19`, which is what the browser test asserts. A number refers to the position in the full list, even when the list is filtered by search.

## Verified on 2026-12-20

Against a fresh local PostgreSQL 16 test database, after migrations and `prisma/seed.ts`:

| Check | Result |
|---|---|
| Active `CARE_ACCESS` consents granted to the ASHA account | 26 |
| Workspace patient profiles (`ws-padma-pat-*`, including the revoked one) | 26 |
| Revoked consent `ws-padma-consent-revoked` | `REVOKED` |
| Workspace home visits | 8 |
| ASHA reminders (overdue) | 2 (1) |
| Idempotency: `seed-asha-workspace.ts --apply` run twice more | Counts unchanged: 26 profiles, 26 consents, 8 visits, 2 reminders |
| `tests/unit/reminders.test.ts` "seeded workspace has one overdue and one upcoming reminder" | Pass |
| Browser: select patient 20, add visit, reminder on dashboard, revoked patient denied (page, API and voice) | Pass ([TESTING.md](TESTING.md)) |

## Running the seed

```bash
# Full demo data (DESTRUCTIVE for the target database: the base seed clears demo tables first)
npm run setup               # prisma migrate deploy && tsx prisma/seed.ts

# Workspace only, on a database that already has the base seed (adds rows, deletes nothing)
npx tsx prisma/seed-asha-workspace.ts            # dry run: prints the target host
npx tsx prisma/seed-asha-workspace.ts --apply    # applies
```

The workspace seed is **idempotent and non-destructive**. It uses fixed IDs and `upsert` with an empty `update`, so a re-run changes nothing and never overwrites or deletes. It needs the base ASHA account to exist and stops with a clear error if it does not. With R3 encryption enabled, `DATA_ENCRYPTION_KEY` must be set.

## Using it

1. Sign in as the ASHA worker. The dashboard shows the workspace and a reminders card with the overdue reminder first.
2. **Patients** lists all 26 patients with their numbers.
3. Select any patient by voice (number or name). The patient page shows the number (`#20`), and the assistant panel shows the active patient.

## Limits

- The 26 patients are seed data. Real use would fill the list through assisted registration or patients sharing with the worker.
- If an earlier patient's consent ends, the later patients' list numbers move up by one. Numbers stay stable when patients are *added*.
- The list has no paging. It was exercised with 26 patients, not hundreds.
