// Closed-loop care tasks across roles: doctor creates → patient reports → ASHA/doctor confirm.
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

test.describe.configure({ mode: "serial" });
const unique = `${Date.now()}`.slice(-5);

async function openLakshmi(page: Page) {
  await page.goto("/patients");
  await page.getByRole("link", { name: /Lakshmi/ }).first().click();
  await expect(page.getByTestId("patient-name")).toContainText("Lakshmi");
}

test("doctor dashboard shows overdue follow-ups with barriers and completions awaiting confirmation", async ({ page }) => {
  await login(page, "dr.srinivas@sushra.in", "Doctor");
  await expect(page.getByTestId("doctor-overdue")).toContainText("Repeat CBC after iron course");
  await expect(page.getByTestId("doctor-overdue")).toContainText("No transport");
  await expect(page.getByTestId("doctor-awaiting")).toContainText("BP check at PHC");
});

test("doctor creates a referral assigned to the patient's ASHA worker", async ({ page }) => {
  await login(page, "dr.srinivas@sushra.in", "Doctor");
  await openLakshmi(page);
  await page.getByLabel("Type", { exact: true }).selectOption("REFERRAL");
  await page.getByLabel("Title").fill(`Eye check ${unique}`);
  await page.getByLabel("Instructions for the patient").fill("Visit ophthalmology for a diabetic eye screening.");
  await page.getByLabel("Referred to (department / facility)").fill("Ophthalmology OPD");
  await page.getByLabel("Assign follow-up to ASHA worker").selectOption({ label: "Padma Kumari (ASHA, Gollapudi)" });
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText("Referral created.")).toBeVisible();
  await expect(page.getByTestId("task").filter({ hasText: `Eye check ${unique}` })).toContainText("Pending");
});

test("patient sees it in the care plan and reports done — the referral is NOT confirmed by that", async ({ page }) => {
  await login(page);
  await page.goto("/care-plan");
  const t = page.getByTestId("task").filter({ hasText: `Eye check ${unique}` }).first();
  await expect(t).toBeVisible();
  await expect(t.getByRole("button", { name: "Confirm completed" })).toHaveCount(0);
  await t.getByRole("button", { name: "I've done this" }).click();
  await expect(page.getByText("Your care team will confirm it.")).toBeVisible();
  await expect(page.getByTestId("task").filter({ hasText: `Eye check ${unique}` }).first().getByTestId("task-status")).toHaveText("Patient says done — awaiting confirmation");
});

test("ASHA sees assigned follow-ups; can confirm a visit but not a referral", async ({ page }) => {
  await login(page, "padma.asha@sushra.in", "ASHA worker");
  await expect(page.getByTestId("asha-followups")).toContainText(`Eye check ${unique}`);
  await openLakshmi(page);
  const referral = page.getByTestId("task").filter({ hasText: `Eye check ${unique}` });
  await expect(referral.getByRole("button", { name: "Confirm completed" })).toHaveCount(0);
  const visit = page.getByTestId("task").filter({ hasText: "BP check at PHC" });
  await visit.getByRole("button", { name: "Confirm completed" }).click();
  await visit.getByRole("button", { name: "Save" }).click();
  await expect(visit.getByRole("alert")).toContainText("Add a short note");
  await visit.getByLabel("How was completion confirmed? (required)").fill("Saw PHC BP register entry");
  await visit.getByRole("button", { name: "Save" }).click();
  await expect(visit.getByTestId("task-status")).toHaveText("Confirmed by care team");
});

test("doctor confirms the referral with evidence", async ({ page }) => {
  await login(page, "dr.srinivas@sushra.in", "Doctor");
  await expect(page.getByTestId("doctor-awaiting")).toContainText(`Eye check ${unique}`);
  await openLakshmi(page);
  const referral = page.getByTestId("task").filter({ hasText: `Eye check ${unique}` });
  await referral.getByRole("button", { name: "Confirm completed" }).click();
  await referral.getByLabel("How was completion confirmed? (required)").fill("Ophthalmology screening report received");
  await referral.getByRole("button", { name: "Save" }).click();
  await expect(referral.getByTestId("task-status")).toHaveText("Confirmed by care team");
});

test("voice: 'show my care plan' (en) and Telugu open the care plan; it appears on the timeline", async ({ page }) => {
  await login(page);
  await expect(page.getByTestId("patient-followups")).toContainText("Repeat CBC");
  const box = page.getByLabel("Type a command for the assistant");
  if (!(await box.isVisible())) await page.getByRole("button", { name: "Open voice assistant" }).click();
  await expect(box).toBeVisible();
  await box.fill("నా ఫాలో-అప్ పనులు చూపించు");
  await box.press("Enter");
  await page.waitForURL("**/care-plan");
  await page.goto("/timeline");
  await page.getByRole("button", { name: "Care tasks" }).click();
  await expect(page.getByTestId("timeline-item").filter({ hasText: "Referral: Diabetes clinic review" })).toBeVisible();
});
