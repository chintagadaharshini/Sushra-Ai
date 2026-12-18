import { defineConfig } from "vitest/config";
import { TEST_DATABASE_URL } from "./tests/setup/test-db";
import path from "node:path";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } }, // render server components in tests
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "tests/setup/server-only-stub.ts") } },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/setup/global-setup.ts"],
    env: { DATABASE_URL: TEST_DATABASE_URL, SESSION_SECRET: "test-secret-test-secret-test-secret" },
    fileParallelism: false,
  },
});
