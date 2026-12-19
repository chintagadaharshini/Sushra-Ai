import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Isolated regression suite: pure tests only (no database, no network). Safe to run anywhere.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/setup/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: [
      "tests/benchmark/**/*.test.ts",
      "tests/unit/voice-tuning.test.ts",
      "tests/unit/executor.test.ts",
      "tests/unit/intents.test.ts",
      "tests/unit/health-diary.test.ts",
      "tests/unit/speech.test.ts",
      "tests/unit/explain.test.ts",
      "tests/unit/http-reliability.test.ts",
      "tests/unit/r1-*.test.ts",
      "tests/unit/r4-*.test.ts",
    ],
  },
});
