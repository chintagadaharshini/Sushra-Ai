
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { login } from "./helpers";

test("voice navigation persists its audit event", async ({ page }) => {

  const url = new URL(process.env.DATABASE_URL ?? "");

  const isNeonE2E =
    url.hostname ===
      "ep-soft-mouse-bi3u6myk.c-5.ap-southeast-1.aws.neon.tech" &&
    url.pathname === "/neondb";

  const isLocalRegression =
    url.hostname === "127.0.0.1" &&
    url.port === "55432" &&
    url.pathname === "/sushra_regression" &&
    url.username === "sushra_regression" &&
    process.env.BASE_URL === "http://127.0.0.1:3100";

  if (!isNeonE2E && !isLocalRegression) {
    throw new Error("E2E database required");
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    await login(page);

    const me = await page.request.get("/api/me");

    expect(me.ok()).toBeTruthy();

    const { user } = await me.json();

    async function countEvents() {
      const result = await pool.query(
        `SELECT COUNT(*)::int AS count
         FROM "AuditEvent"
         WHERE "userId" = $1
           AND "action" = $2
           AND "channel" = 'VOICE'
           AND "outcome" = 'SUCCESS'`,
        [user.id, "VOICE_OPEN_RECORDS"]
      );

      return Number(result.rows[0].count);
    }

    const before = await countEvents();

    await page.getByRole("button", {
      name: "Open voice assistant",
    }).click();

    const box = page.getByLabel(
      "Type a command for the assistant"
    );

    await box.fill("Open my health records");

    await box.press("Enter");

    await page.waitForURL("**/records");

    await expect.poll(
      countEvents,
      {
        timeout: 15000,
        message: "Waiting for persisted voice audit event",
      }
    ).toBeGreaterThan(before);

  } finally {
    await pool.end();
  }
});
