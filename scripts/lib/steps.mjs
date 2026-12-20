// Shared steps for the one-command scripts. Node built-ins only: these run before `npm ci`.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const run = (cmd, env = process.env) => execSync(cmd, { stdio: "inherit", env });

export function checkNode() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 20) throw new Error(`Node.js 20 or newer is needed (this is ${process.versions.node}). Download: https://nodejs.org`);
}

export function installPackages() {
  // npm writes this file at the end of every successful install.
  const done = "node_modules/.package-lock.json";
  if (fs.existsSync(done) && fs.statSync(done).mtimeMs >= fs.statSync("package-lock.json").mtimeMs) return;
  if (fs.existsSync("node_modules/next") && fs.existsSync("node_modules/vitest") && fs.existsSync("node_modules/@vitest/coverage-v8")) return;
  console.log("[setup] Installing packages ...");
  run("npm ci --no-audit --no-fund --loglevel=error", { ...process.env, NODE_ENV: "development" });
}

function newest(p) {
  const s = fs.statSync(p);
  if (!s.isDirectory()) return s.mtimeMs;
  return Math.max(0, ...fs.readdirSync(p).filter((f) => f !== "generated").map((f) => newest(path.join(p, f))));
}

/** Builds the web app only when there is no build or the code is newer than the build. */
export function buildApp() {
  const id = ".next/BUILD_ID";
  const sources = ["src", "public", "package.json", "next.config.mjs"].filter((p) => fs.existsSync(p));
  if (fs.existsSync(id) && fs.statSync(id).mtimeMs > Math.max(...sources.map(newest))) return;
  console.log("[setup] Building the app ...");
  run("npx prisma generate");
  // The build only needs these to be present (a fresh copy has no .env yet). The running app reads the real values.
  const placeholders = { DATABASE_URL: "postgresql://build@localhost:5432/build", SESSION_SECRET: "build-time-only-not-a-secret" };
  run("npx next build", { ...placeholders, ...process.env, NODE_ENV: "production" });
}
