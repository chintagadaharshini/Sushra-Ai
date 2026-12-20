// One command from a fresh clone to a running app: `npm run up`. Needs only Node.js 20+.
// Existing .env files are used as they are and never changed; existing data is never re-seeded.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { isLocalUrl, localUrl, portOpen, startLocalDb } from "./lib/local-db.mjs";
import { buildApp, checkNode, installPackages } from "./lib/steps.mjs";

let stopDb = async () => {};
try {
  checkNode();
  installPackages();

  const port = process.env.PORT ?? "3000";
  if (!fs.existsSync(".env")) {
    const secret = () => randomBytes(32).toString("base64");
    fs.writeFileSync(
      ".env",
      [
        "# Created by `npm run up`. Keep DATA_ENCRYPTION_KEY: saved health records cannot be read without it.",
        `DATABASE_URL="${localUrl("sushra")}"`,
        `SESSION_SECRET="${secret()}"`,
        `DATA_ENCRYPTION_KEY="${secret()}"`,
        `VOICE_AGENT_SHARED_SECRET="${secret()}"`,
        'VOICE_AGENT_URL="http://127.0.0.1:7860"',
        `APP_BASE_URL="http://localhost:${port}"`,
        "",
      ].join("\n"),
      { mode: 0o600 },
    );
    console.log("[setup] Created .env with new random secrets");
  }
  const dotenv = await import("dotenv");
  dotenv.config({ quiet: true });
  if (await portOpen(Number(port))) throw new Error(`Port ${port} is already in use. Close that program, or set PORT to another number.`);

  if (isLocalUrl(process.env.DATABASE_URL)) {
    const name = new URL(process.env.DATABASE_URL).pathname.slice(1);
    stopDb = await startLocalDb(name);
  }
  buildApp();
  console.log(`\n[ready] Sushra AI is starting on http://localhost:${port}  (press Ctrl+C to stop)\n`);
  process.env.PORT = port;
  // Same start as production: migrations, seed only if the database is empty, then the web server.
  const { startServer } = await import("./render-start.mjs");
  process.exitCode = await startServer();
} catch (e) {
  console.error(`\n[setup] ${e.message}\n`);
  process.exitCode = 1;
} finally {
  await stopDb();
}
