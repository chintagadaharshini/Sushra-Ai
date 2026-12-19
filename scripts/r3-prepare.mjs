// Synthetic, isolated demo database only. Never drop a schema or reseed existing accounts.
import pg from "pg";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const url = new URL(process.env.DATABASE_URL);
if (
  !["postgresql:", "postgres:"].includes(url.protocol) ||
  url.hostname !== "127.0.0.1" ||
  url.port !== "55432" ||
  url.pathname !== "/sushra_regression" ||
  url.search ||
  !process.env.DATA_ENCRYPTION_KEY ||
  Buffer.from(process.env.DATA_ENCRYPTION_KEY, "base64").length !== 32
)
  throw Error("Run r3-local.ps1 in this terminal first");
const client = new pg.Client({ connectionString: url.href });
await client.connect();
const scalar = async (q) => (await client.query(q)).rows[0].result;
const node = (...args) =>
  execFileSync(process.execPath, args, { stdio: "inherit" });
try {
  if (
    !(await scalar("SELECT current_database()='sushra_regression' AS result"))
  )
    throw Error("Database mismatch");
  const has = async (name) =>
    scalar(`SELECT to_regclass('public."${name}"') IS NOT NULL AS result`);
  if ((await has("_prisma_migrations")) || !(await has("User"))) {
    node("node_modules/prisma/build/index.js", "migrate", "deploy");
  } else if (!(await has("ShareLink"))) {
    // Existing test databases made by apply-migrations-offline have no Prisma history.
    const sql = readFileSync(
      "prisma/migrations/20261219110000_r3_record_sharing/migration.sql",
      "utf8",
    );
    await client.query("BEGIN;\n" + sql + "\nCOMMIT;");
  }
  if (!(await scalar('SELECT EXISTS(SELECT 1 FROM "User") AS result'))) {
    const empty = await scalar(
      `SELECT NOT EXISTS (SELECT 1 FROM "HealthRecord" UNION ALL SELECT 1 FROM "ReportUpload" UNION ALL SELECT 1 FROM "Facility" UNION ALL SELECT 1 FROM "ConsentLog") AS result`,
    );
    if (!empty) throw Error("Partial data found. Refusing to seed.");
    node("--import", "tsx", "prisma/seed.ts", "--empty-only");
  } else {
    node("--import", "tsx", "scripts/encrypt-existing.ts", "--apply");
  }
  console.table(
    (
      await client.query(
        `SELECT left(summary,12) AS encrypted_summary, left("detailsJson",12) AS encrypted_details FROM "HealthRecord" WHERE summary LIKE 'v1:%' AND "detailsJson" LIKE 'v1:%' LIMIT 3`,
      )
    ).rows,
  );
} finally {
  await client.end();
}
