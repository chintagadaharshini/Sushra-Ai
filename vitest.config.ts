import { defineConfig } from "vitest/config";
import { TEST_DATABASE_URL, TEST_ENCRYPTION_KEY } from "./tests/setup/test-db";
import path from "node:path";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } }, // render server components in tests
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "tests/setup/server-only-stub.ts") } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/setup/global-setup.ts"],
    env: { DATABASE_URL: TEST_DATABASE_URL, SESSION_SECRET: "test-secret-test-secret-test-secret", DATA_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY },
    fileParallelism: false,
    testTimeout: 30_000, // slow or busy computers; speed is measured by `npm run perf`, not here
    coverage: {
      provider: "v8",
      // Backend and logic: every API route, server module and shared library, including files no test loads.
      // Screens (.tsx) are covered by the Playwright tests in e2e/, which this number does not count.
      include: ["src/server/**/*.ts", "src/lib/**/*.ts", "src/app/api/**/*.ts"],
      exclude: ["src/lib/i18n/messages.ts"], // translation table, no logic
      reporter: ["text-summary", "html", "json-summary"],
      reportsDirectory: "coverage",
      thresholds: { statements: 60, branches: 60, functions: 60, lines: 60 },
    },
  },
});
