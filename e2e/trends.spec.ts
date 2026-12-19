// R2 health trends: reached through the real navigation by each role, filters, empty state, phone layout.
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

const kinds = async (page: Page) => [...new Set(await page.getByTestId("trend-series").evaluateAll((els) => els.map((e) => e.getAttribute("data-key")!.split("|")[1])))].sort();
const filter = (page: Page, name: string) => page.getByRole("group", { name: "Measurement type" }).getByRole("button", { name, exact: true });

async function checkFilters(page: Page) {
  await expect(page.getByTestId("trend-series").first()).toBeVisible();
  let calls = 0;
  page.on("request", (r) => { if (r.url().includes("/api/trends")) calls++; });
  for (const [name, expected] of [
    ["Blood sugar", ["FBS", "GLUCOSE", "HBA1C"]],
    ["Blood count", ["HGB", "MCV", "PLT", "RBC", "WBC"]],
    ["Haemoglobin", ["HGB"]],
    ["Cholesterol", ["HDL", "LDL", "TCHOL", "TG"]],
    ["Thyroid", ["FT4", "TSH"]],
    ["Blood pressure", ["BLOOD_PRESSURE"]],
    ["Weight", ["WEIGHT"]],
  ] as const) {
    await filter(page, name).click();
    await expect(filter(page, name)).toHaveAttribute("aria-pressed", "true");
    expect(await kinds(page)).toEqual(expected);
  }
  expect(calls).toBe(0); // filtering never goes back to the server
}

test("patient: Health Trends from the menu, filters, reference band and original report link", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Health Trends" }).first().click();
  await page.waitForURL("**/trends");
  await checkFilters(page);
  await filter(page, "Cholesterol").click();
  const hdl = page.locator('[data-testid="trend-series"][data-key^="LAB|HDL|"]');
  await expect(hdl.getByText("Lab reference range: 40 or above mg/dL")).toBeVisible();
  await hdl.getByText(/Source reports/).click();
  await hdl.getByRole("link").first().click();
  await page.waitForURL(/\/records\/[^/]+$/);
});

for (const [role, email] of [["Doctor", "dr.srinivas@sushra.in"], ["ASHA worker", "padma.asha@sushra.in"]] as const) {
  test(`${role}: consenting patient's trends from the patient page`, async ({ page }) => {
    await login(page, email, role);
    await page.goto("/patients");
    await page.getByRole("link", { name: /Lakshmi/ }).first().click();
    await page.getByRole("link", { name: "Timeline & trends" }).click();
    await checkFilters(page);
    const s = page.getByTestId("trend-series").first();
    await filter(page, "Thyroid").click();
    await s.getByText(/Source reports/).click();
    await expect(s.getByRole("link").first()).toHaveAttribute("href", /^\/patients\/[^/]+\/records\/[^/]+$/);
  });
}

test("empty date range and failed request are explained, and retry works", async ({ page }) => {
  await login(page);
  await page.goto("/trends");
  await expect(page.getByTestId("trend-series").first()).toBeVisible();
  await page.getByLabel("From").fill("2099-01-01");
  await expect(page.getByTestId("trends-empty")).toContainText("No results in these dates");
  await page.route("**/api/trends**", (r) => r.fulfill({ status: 500, json: {} }));
  await page.getByLabel("From").fill("2020-01-01");
  await expect(page.getByText("Couldn't load trends.")).toBeVisible();
  await page.unroute("**/api/trends**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("trend-series").first()).toBeVisible();
});

test("phone: no horizontal overflow, large filter buttons", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 760 } })).newPage();
  await login(page);
  await page.goto("/trends");
  await expect(page.getByTestId("trend-series").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  for (const b of await page.getByRole("group", { name: "Measurement type" }).getByRole("button").all()) {
    const r = (await b.boundingBox())!;
    expect(r.height).toBeGreaterThanOrEqual(44);
    expect(r.x + r.width).toBeLessThanOrEqual(375);
  }
});
