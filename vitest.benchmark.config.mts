import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Isolated voice benchmark: pure functions only, no database, no network.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/setup/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/benchmark/**/*.test.ts", "tests/unit/voice-tuning.test.ts"],
  },
});
