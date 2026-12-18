import { defineConfig } from "vitest/config";
export default defineConfig({test: {include: ["tests/unit/studio-confirmation.test.ts"], environment: "node"}});
