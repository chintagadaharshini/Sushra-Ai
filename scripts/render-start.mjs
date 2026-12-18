// Production start (Render): check config, apply migrations, seed ONLY an empty database, start Next.js.
// The seed wipes all tables, so it must never run against a database that already has users.
import { execSync, spawn } from "node:child_process";
import pg from "pg";
import "dotenv/config";

const run = (cmd) => execSync(cmd, { stdio: "inherit", env: process.env });
const warn = (m) => console.error(`\n[config] WARNING: ${m}\n`);

const url = process.env.DATABASE_URL;
if (!url || !/^postgres(ql)?:\/\//.test(url)) {
  console.error("\n[config] ERROR: DATABASE_URL must be a PostgreSQL connection string (postgresql://…). On Render use the database's Internal Database URL.\n");
  process.exit(1);
}
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) warn("SESSION_SECRET is missing or shorter than 16 characters — sign-in and registration will be refused.");
if (!process.env.VOICE_AGENT_SHARED_SECRET) warn("VOICE_AGENT_SHARED_SECRET is not set — Sarvam voice and Studio voice are disabled.");
if (!process.env.VOICE_AGENT_URL) warn("VOICE_AGENT_URL is not set — the app will look for the voice agent on localhost.");

run("npx prisma migrate deploy");

const client = new pg.Client({ connectionString: url });
await client.connect();
const { rows } = await client.query('SELECT COUNT(*)::int AS n FROM "User"');
await client.end();
if (rows[0].n === 0) {
  console.log("[db] Empty database: seeding sample accounts");
  run("npx tsx prisma/seed.ts");
} else {
  console.log(`[db] ${rows[0].n} users found: keeping existing data (no re-seed)`);
}

const port = process.env.PORT ?? "3000";
const next = spawn("npx", ["next", "start", "-H", "0.0.0.0", "-p", port], { stdio: "inherit", env: process.env });
next.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => next.kill(sig));
