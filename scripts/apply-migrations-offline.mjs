// Recreates the database schema by running prisma/migrations/*/migration.sql directly with `pg`.
// For tests and environments where Prisma's migration engine cannot be downloaded.
// DESTRUCTIVE: drops the "public" schema first. Use `npm run db:migrate` (prisma migrate deploy) for real databases.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import "dotenv/config";

export async function applyMigrationsOffline(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS "public" CASCADE; CREATE SCHEMA "public";');
    const dir = path.resolve("prisma/migrations");
    for (const m of fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory()).sort()) {
      await client.query(fs.readFileSync(path.join(dir, m, "migration.sql"), "utf8"));
    }
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await applyMigrationsOffline();
  console.log("✔ Schema recreated from prisma/migrations");
}
