// A private PostgreSQL for machines without one. The first use downloads official PostgreSQL 16 binaries
// (npm package "embedded-postgres") into .local/, which git ignores. It listens only on this computer, on
// its own port, so a PostgreSQL that is already installed is never touched.
import { execSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";

const VERSION = "16.16.0-beta.19";
export const LOCAL_DB_PORT = Number(process.env.LOCAL_DB_PORT ?? 55433);
const HOME = path.resolve(".local");
const DATA = path.join(HOME, "pgdata");

export const localUrl = (name) => `postgresql://postgres:postgres@127.0.0.1:${LOCAL_DB_PORT}/${name}`;
export const isLocalUrl = (url) => {
  try {
    const u = new URL(url);
    return ["127.0.0.1", "localhost"].includes(u.hostname) && u.port === String(LOCAL_DB_PORT);
  } catch {
    return false;
  }
};

export const portOpen = (port, host = "127.0.0.1") =>
  new Promise((resolve) => {
    const s = net.connect({ port, host });
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
  });

/** Makes sure the private server runs and `name` exists. Returns stop(), which does nothing if it was already running. */
export async function startLocalDb(name) {
  let stop = async () => {};
  if (!(await portOpen(LOCAL_DB_PORT))) {
    const entry = path.join(HOME, "node_modules/embedded-postgres/dist/index.js");
    const manifest = path.join(HOME, "node_modules/embedded-postgres/package.json");
    if (!fs.existsSync(entry) || JSON.parse(fs.readFileSync(manifest, "utf8")).version !== VERSION) {
      console.log("[db] First run: downloading PostgreSQL 16 into .local/ ...");
      fs.mkdirSync(HOME, { recursive: true });
      fs.writeFileSync(path.join(HOME, "package.json"), '{ "private": true }\n');
      // The platform package's own install step only creates library links (macOS/Linux), and it is needed there.
      execSync(`npm install --no-audit --no-fund --loglevel=error embedded-postgres@${VERSION}`, { cwd: HOME, stdio: "inherit" });
    }
    const { default: EmbeddedPostgres } = await import(pathToFileURL(entry).href);
    const server = new EmbeddedPostgres({
      databaseDir: DATA, user: "postgres", password: "postgres", port: LOCAL_DB_PORT, persistent: true,
      initdbFlags: ["--encoding=UTF8", "--locale=C"], // Telugu and Hindi text need UTF-8 on every system
      postgresFlags: ["-c", "listen_addresses=127.0.0.1"],
      onLog: () => {}, onError: (e) => e && /FATAL|PANIC/.test(String(e)) && console.error(`[db] ${e}`),
    });
    if (!fs.existsSync(path.join(DATA, "PG_VERSION"))) await server.initialise();
    await server.start();
    stop = () => server.stop();
    console.log(`[db] PostgreSQL is running on 127.0.0.1:${LOCAL_DB_PORT}`);
  }
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: localUrl("postgres") });
  try {
    await client.connect();
    const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (!rowCount) await client.query(`CREATE DATABASE "${name.replace(/"/g, "")}"`);
  } catch (e) {
    await stop();
    throw new Error(`Port ${LOCAL_DB_PORT} does not answer as Sushra's local database (${e.message}). Set LOCAL_DB_PORT to a free port.`);
  } finally {
    await client.end().catch(() => {});
  }
  return stop;
}
