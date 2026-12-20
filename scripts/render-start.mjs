// Production start (Render, Docker, `npm run up`): check config, apply migrations, seed ONLY an empty database, start Next.js.
// The seed wipes all tables, so it must never run against a database that already has users.
import { execSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import "dotenv/config";

const run = (cmd) => execSync(cmd, { stdio: "inherit", env: process.env });
const warn = (m) => console.error(`\n[config] WARNING: ${m}\n`);

/** Resolves with the web server's exit code. */
export async function startServer() {
  const url = process.env.DATABASE_URL;
  if (!url || !/^postgres(ql)?:\/\//.test(url)) {
    console.error("\n[config] ERROR: DATABASE_URL must be a PostgreSQL connection string (postgresql://…). On Render use the database's Internal Database URL.\n");
    return 1;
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
  // Next is started with this Node.js directly: `npx` cannot be spawned without a shell on Windows.
  const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", port], { stdio: "inherit", env: process.env });
  for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => next.kill(sig));
  return new Promise((resolve) => next.on("exit", (code) => resolve(code ?? 0)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await startServer());
