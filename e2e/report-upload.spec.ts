// Upload a synthetic lab report → check/correct the preview → save → evidence-backed explanation.
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("PDF upload: flagged preview → patient confirms → record with source lines and original file", async ({ page }) => {
  await login(page);
  await page.goto("/records");
  await page.getByRole("link", { name: "Upload a report" }).click();
  await page.getByLabel("Report file").setInputFiles("samples/reports/synthetic-cbc-report.pdf");
  await expect(page.getByTestId("draft-row")).toHaveCount(6);
  const vitD = page.getByTestId("draft-row").filter({ hasText: "Vitamin D" });
await expect(vitD.getByTestId("row-issue").first())
  .toContainText("Reference range not recognised or not printed");  await expect(page.getByLabel("Report date")).toHaveValue("2026-12-02");
  // Save is blocked until the person says they compared the values
  const save = page.getByRole("button", { name: "Save as a record" });
  await expect(save).toBeDisabled();
  await page.getByLabel(/I have compared these values/).check();
  await save.click();
  await page.waitForURL(/\/records\/[^/]+$/);
  await expect(page.getByTestId("source-line").first()).toContainText("Haemoglobin 11.2 g/dL 12.0 - 15.5");
  await expect(page.getByTestId("original-file")).toHaveAttribute("href", /\/api\/reports\/.+\/file/);
  await page.getByTestId("explain-te").click();
  await expect(page.getByTestId("explanation")).toBeVisible();
  await expect(page.getByTestId("evidence").first()).toContainText("Haemoglobin 11.2 g/dL");
  // Uploading the same file again is caught as a duplicate
  await page.goto("/records/upload");
  await page.getByLabel("Report file").setInputFiles("samples/reports/synthetic-cbc-report.pdf");
  await expect(page.getByRole("alert").filter({ hasText: "already uploaded" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the saved record" })).toBeVisible();
    await expect(vitD.getByTestId("row-issue").first())
    .toContainText("Reference range not recognised or not printed");

  await expect(page.getByLabel("Report date"))
    .toHaveValue("2026-12-02");
});
