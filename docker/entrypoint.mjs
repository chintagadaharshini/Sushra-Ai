// Container start: create this installation's random secrets once (kept in the "secrets" volume, next to the
// database volume they belong to), then run the normal production start.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { startServer } from "../scripts/render-start.mjs";

for (const name of ["SESSION_SECRET", "DATA_ENCRYPTION_KEY", "VOICE_AGENT_SHARED_SECRET"]) {
  const file = `/data/${name}`;
  if (!fs.existsSync(file)) fs.writeFileSync(file, randomBytes(32).toString("base64"), { mode: 0o600 });
  process.env[name] = fs.readFileSync(file, "utf8");
}
process.exit(await startServer());
