// Changes the password of the one administrator account (admin@sushra.in) and nothing else.
// Run: node scripts/set-admin-password.mjs
// Both answers are typed or pasted at hidden prompts: never put them on the command line.
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import pg from "pg";

const EMAIL = "admin@sushra.in";
const tty = Boolean(process.stdin.isTTY);
const hidden = new Writable({ write: (_chunk, _enc, done) => done() });
const rl = createInterface({ input: process.stdin, output: hidden, terminal: tty });
const lines = rl[Symbol.asyncIterator]();
rl.on("SIGINT", () => {
  console.log("\nCancelled. Nothing was changed.");
  process.exit(1);
});

async function ask(label) {
  process.stdout.write(label);
  const { value, done } = await lines.next();
  process.stdout.write("\n");
  if (done) throw new Error("No input.");
  return value.trim();
}

// Same format as hashPassword in src/server/crypto.ts.
function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(password, salt, 64).toString("hex")}`;
}

function passwordProblem(p) {
  if (p.length < 12 || p.length > 100) return "Use 12 to 100 characters.";
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return "Include at least one letter and one number.";
  if (/sushra/i.test(p)) return "Do not use the project name in the password.";
  return null;
}

let client;
try {
  const raw = await ask("Database URL (hidden): ");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("That is not a database URL.");
  }
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Error("The URL must start with postgresql://");
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (!local && !url.hostname.includes(".")) throw new Error("This looks like Render's Internal Database URL. Copy the External Database URL instead.");

  const password = await ask("New admin password (hidden): ");
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  if ((await ask("Type it again (hidden): ")) !== password) throw new Error("The passwords do not match.");

  // TLS is set here, so drop the URL's own ssl options.
  for (const k of [...url.searchParams.keys()]) if (k.startsWith("ssl")) url.searchParams.delete(k);
  client = new pg.Client({ connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: true }, connectionTimeoutMillis: 20_000 });
  await client.connect();

  await client.query("BEGIN");
  const r = await client.query('UPDATE "User" SET "passwordHash" = $1 WHERE email = $2 AND role = $3', [hashPassword(password), EMAIL, "ADMIN"]);
  if (r.rowCount !== 1) {
    await client.query("ROLLBACK");
    throw new Error(`Expected one administrator account (${EMAIL}) but found ${r.rowCount}.`);
  }
  await client.query("COMMIT");
  console.log(`Done. The password for ${EMAIL} was changed. Nothing else was touched.`);
} catch (e) {
  // Driver errors can contain connection details, so print only the code for those.
  console.error(e?.code ? `Could not update the database (${e.code}). Nothing was changed.` : `${e.message} Nothing was changed.`);
  process.exitCode = 1;
} finally {
  rl.close();
  await client?.end().catch(() => {});
}
