// Deliberately omit the project's destructive global test setup.
import { defineConfig } from "vitest/config";
import path from "node:path";
const url = new URL(process.env.DATABASE_URL ?? "file://invalid");
if (
  url.hostname !== "127.0.0.1" ||
  url.port !== "55432" ||
  url.pathname !== "/sushra_regression" ||
  url.search
)
  throw Error("Run scripts/r3-local.ps1 first");
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve("src"),
      "server-only": path.resolve("tests/setup/server-only-stub.ts"),
    },
  },
  test: {
    include: ["tests/unit/r3-sharing.test.ts"],
    pool: "threads",
    maxWorkers: 1,
  },
});
