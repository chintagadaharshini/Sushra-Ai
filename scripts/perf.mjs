// One command for the performance check: `npm run perf`. Fails if any voice action takes 4 seconds or more.
//   npm run perf              app only (no keys needed)
//   npm run perf -- --speech  also measures real speech through the Studio voice agent (needs Sarvam and Groq keys)
// Runs a production build against its own database (sushra_perf_test), so demo data is never changed.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { localUrl, portOpen, startLocalDb } from "./lib/local-db.mjs";
import { buildApp, checkNode, installPackages, run } from "./lib/steps.mjs";

const PORT = Number(process.env.PERF_PORT ?? 3210);
const BASE = `http://localhost:${PORT}`;
const node = (args, env) => spawnSync(process.execPath, args, { stdio: "inherit", env }).status ?? 1;

let stopDb = async () => {};
let web;
let code = 1;
try {
  checkNode();
  installPackages();
  if (await portOpen(PORT)) throw new Error(`Port ${PORT} is already in use. Set PERF_PORT to a free port.`);
  buildApp();
  const url = process.env.PERF_DATABASE_URL ?? localUrl("sushra_perf_test");
  if (!/_test$/.test(new URL(url).pathname)) throw new Error("PERF_DATABASE_URL is wiped on every run, so its name must end in _test.");
  if (!process.env.PERF_DATABASE_URL) stopDb = await startLocalDb("sushra_perf_test");
  const secret = () => randomBytes(32).toString("base64");
  const env = { ...process.env, DATABASE_URL: url, SESSION_SECRET: secret(), DATA_ENCRYPTION_KEY: secret(), APP_BASE_URL: BASE, NODE_ENV: "production", BASE_URL: BASE };
  run("node scripts/apply-migrations-offline.mjs", env);
  run("npx tsx prisma/seed.ts", env);

  const next = () => spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: ["ignore", "ignore", "inherit"], env });
  web = next();
  const deadline = Date.now() + 60_000;
  while (!(await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false))) {
    if (web.exitCode !== null || Date.now() > deadline) throw new Error("The app did not start.");
    await new Promise((r) => setTimeout(r, 250));
  }
  fs.mkdirSync("perf-results", { recursive: true });
  code = node(["node_modules/tsx/dist/cli.mjs", "tests/performance/app.ts"], env);

  if (process.argv.includes("--speech")) {
    const python = process.env.PYTHON ?? ["voice-agent/.venv/Scripts/python.exe", "voice-agent/.venv/bin/python"].map((p) => path.resolve(p)).find((p) => fs.existsSync(p)) ?? "python3";
    const r = spawnSync(python, ["tests/measure_latency.py"], { cwd: "voice-agent", stdio: "inherit", env: { ...process.env, PYTHONIOENCODING: "utf8" } });
    code = code || (r.status ?? 1);
  }
} catch (e) {
  console.error(`\n[perf] ${e.message}\n`);
  code = 1;
} finally {
  web?.kill();
  await stopDb();
}
process.exitCode = code;
