import { test, expect } from "@playwright/test";
import { prepare } from "./helpers";
test("patient shares one record, doctor signs in and loses access on refresh", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120000);
  await prepare(page);
  const auth = await page.request.post("/api/auth/login", {
    data: { role: "PATIENT", identifier: "lakshmi@sushra.in", password: "Sushra@123" },
  });
  expect(auth.ok()).toBeTruthy();
  await page.goto("/privacy");
  await page.getByRole("button", { name: "Share by QR" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").first().check();
  await dialog.locator("select").selectOption("1440");
  await dialog.getByText("Create link", { exact: true }).click();
  await expect(dialog.locator("img")).toHaveAttribute("src", /^data:image\/png/);
  const link = await dialog.getByLabel("Share link").inputValue();
  expect(new URL(link).origin).toEqual(new URL(baseURL!).origin);
  await dialog.getByText("Close", { exact: true }).click();
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await mobile.goto(link);
    await expect(mobile.getByRole("button", { name: /sign in as doctor/i })).toBeVisible({ timeout: 20000 });
    await mobile.getByLabel("Email or mobile number").fill("dr.srinivas@sushra.in");
    await mobile.locator("#pw").fill("Sushra@123");
    await mobile.getByRole("button", { name: /sign in as doctor/i }).click();
    await expect(mobile.locator("article")).toHaveCount(1, { timeout: 15000 });
    await page.getByText("Refresh log").click();
    await expect(page.getByText(/Srinivas viewed/).first()).toBeVisible();
    await page.getByRole("button", { name: "Revoke", exact: true }).first().click();
    await expect(page.getByText("Access revoked.", { exact: true }).last()).toBeVisible();
    await mobile.reload();
    await expect(mobile.getByText("The patient has revoked access.")).toBeVisible();
    await expect(mobile.locator("article")).toHaveCount(0);
  } finally {
    await mobile.close();
  }
});

test("demo link expires on the server after one minute", async ({ page, browser, baseURL }) => {
  test.skip(process.env.SHARE_DEMO_MINUTE !== "true", "Enable demo expiry explicitly");
  test.setTimeout(110000);
  const doctor = await browser.newPage();
  try {
    for (const [p, role, identifier] of [
      [page, "PATIENT", "lakshmi@sushra.in"],
      [doctor, "DOCTOR", "dr.srinivas@sushra.in"],
    ] as const) {
      const auth = await p.request.post(baseURL + "/api/auth/login", {
        data: { role, identifier, password: "Sushra@123" },
      });
      expect(auth.ok()).toBeTruthy();
    }
    const records = (await (await page.request.get("/api/share-links")).json()).records;
    const issued = await page.request.post("/api/share-links", {
      data: { recordIds: [records[0].id], minutes: 1 },
    });
    expect(issued.status()).toBe(201);
    const { url, expiresAt } = await issued.json();
    await doctor.goto(url);
    await expect(doctor.locator("article")).toHaveCount(1, { timeout: 15000 });
    await doctor.waitForTimeout(Math.max(0, Date.parse(expiresAt) - Date.now() + 1200));
    await expect(doctor.locator("article")).toHaveCount(0);
    await doctor.reload();
    await expect(doctor.getByText("This link has expired.")).toBeVisible();
  } finally {
    await doctor.close();
  }
});
