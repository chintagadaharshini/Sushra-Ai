// Recreates the PostgreSQL test database (TEST_DATABASE_URL, see vitest.config.ts) from the
// Prisma migrations and seeds it.
import { TEST_DATABASE_URL } from "./test-db";
// @ts-expect-error -- plain ESM script without type declarations
import { applyMigrationsOffline } from "../../scripts/apply-migrations-offline.mjs";

export default async function setup() {
  const url = TEST_DATABASE_URL;
  await applyMigrationsOffline(url);
  const { seed } = await import("../../prisma/seed");
  await seed(url);
}
