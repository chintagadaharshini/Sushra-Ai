// One command for the automated tests with coverage: `npm test`.
// Uses TEST_DATABASE_URL if set, otherwise Sushra's private PostgreSQL (see lib/local-db.mjs).
// The test database is wiped on every run, so tests/setup refuses any database not named *_test.
import { spawnSync } from "node:child_process";
import { localUrl, startLocalDb } from "./lib/local-db.mjs";
import { checkNode, installPackages } from "./lib/steps.mjs";

checkNode();
installPackages();
let stop = async () => {};
const env = { ...process.env };
if (!env.TEST_DATABASE_URL) {
  stop = await startLocalDb("sushra_test");
  env.TEST_DATABASE_URL = localUrl("sushra_test");
}
const args = process.argv.slice(2);
// A run of selected files cannot reach the project-wide coverage minimum, so it is measured on full runs only.
const full = args.length === 0;
const r = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", ...(full ? ["--coverage"] : args)], { stdio: "inherit", env });
await stop();
process.exitCode = r.status ?? 1;
