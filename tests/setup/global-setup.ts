// Recreates the PostgreSQL test database (TEST_DATABASE_URL, see test-db.ts) from the
// Prisma migrations and seeds it.
import { assertTestDatabase, TEST_DATABASE_URL, TEST_ENCRYPTION_KEY } from "./test-db";
// @ts-expect-error -- plain ESM script without type declarations
import { applyMigrationsOffline } from "../../scripts/apply-migrations-offline.mjs";

export default async function setup() {
  const url = TEST_DATABASE_URL;
  assertTestDatabase(url);
  process.env.DATA_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
  await applyMigrationsOffline(url);
  const { seed } = await import("../../prisma/seed");
  await seed(url);
}
