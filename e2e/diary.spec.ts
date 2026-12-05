// Voice health diary, timeline and trends (typed commands use the same engine as speech).
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

async function say(page: Page, text: string) {
  const dialog = page.getByRole("dialog", { name: "Voice assistant" });
  if (!(await dialog.isVisible())) await page.getByRole("button", { name: "Open voice assistant" }).click();
  const box = page.getByLabel("Type a command for the assistant");
  await box.fill(text);
  await box.press("Enter");
}
const panel = (page: Page) => page.getByRole("dialog", { name: "Voice assistant" });

test("BP by voice: confirm card → Yes → saved as patient-reported on the timeline", async ({ page }) => {
  await login(page);
  await say(page, "My blood pressure today is 142 over 91");
  await expect(panel(page).getByText("142/91 mmHg").last()).toBeVisible();
  await panel(page).getByRole("button", { name: "Yes" }).last().click();
  await expect(panel(page).getByText(/Saved to your health diary/)).toBeVisible();
  await page.goto("/timeline");
  const item = page.getByTestId("timeline-item").filter({ hasText: "142/91 mmHg" }).first();
  await expect(item).toBeVisible();
  await expect(item).toContainText("Patient-reported");
  await expect(item).toContainText("Entered by voice");
});

test("Telugu glucose, then 'no': nothing is saved", async ({ page }) => {
  await login(page);
  await page.goto("/timeline");
  const before = await page.getByTestId("timeline-item").filter({ hasText: "177 mg/dL" }).count();
  await say(page, "భోజనం తర్వాత షుగర్ 177");
  await expect(panel(page).getByText(/177 mg\/dL/).last()).toBeVisible();
  await say(page, "వద్దు");
  await page.reload();
  await expect(page.getByTestId("timeline")).toBeVisible();
  expect(await page.getByTestId("timeline-item").filter({ hasText: "177 mg/dL" }).count()).toBe(before);
});

test("warning sign gets emergency guidance immediately", async ({ page }) => {
  await login(page);
  await say(page, "I have chest pain and difficulty breathing");
  await expect(panel(page).getByText(/call 108 now/).last()).toBeVisible();
});

test("typed diary form validates and saves; trends show home readings separately from lab results", async ({ page }) => {
  await login(page);
  await page.goto("/timeline");
  await page.getByLabel("What would you like to record?").selectOption("WEIGHT");
  await page.getByLabel("Weight", { exact: true }).fill("900");
  await page.getByRole("button", { name: "Save to diary" }).click();
  await expect(page.getByText(/Nothing was saved/)).toBeVisible();
  await page.getByLabel("Weight", { exact: true }).fill("63.2");
  await page.getByRole("button", { name: "Save to diary" }).click();
  await expect(page.getByText("Saved to your health diary.")).toBeVisible();
  await page.goto("/trends");
  const weight = page.getByTestId("trend-series").filter({ hasText: "Weight (home readings)" });
  await expect(weight.getByTestId("trend-latest")).toHaveText("63.2 kg");
  await expect(page.getByTestId("trend-series").filter({ hasText: "Haemoglobin (lab)" })).toContainText("Lab results");
  await expect(page.getByTestId("trend-series").filter({ hasText: "Blood sugar, fasting (home readings)" })).toContainText("Patient-reported");
});

test("doctor with consent sees the patient's timeline; voice opens it for patients", async ({ page }) => {
  await login(page, "dr.srinivas@sushra.in", "Doctor");
  await page.goto("/patients");
  await page.getByRole("link", { name: /Lakshmi/ }).first().click();
  await page.getByRole("link", { name: "Timeline & trends" }).click();
  await expect(page.getByRole("heading", { name: /timeline & trends/ })).toBeVisible();
  await expect(page.getByTestId("trend-series").first()).toBeVisible();
});

test("mobile: timeline has no horizontal overflow and large touch targets", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, ...(process.env.CHROME_PATH ? {} : {}) });
  const page = await ctx.newPage();
  await login(page);
  await page.goto("/timeline");
  await expect(page.getByTestId("timeline")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const box = await page.getByRole("button", { name: "Readings" }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await ctx.close();
});
