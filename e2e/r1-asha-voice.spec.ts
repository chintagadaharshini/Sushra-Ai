// R1: ASHA voice visits, patient selection, reminders. WRITES TO THE DATABASE.
// Runs only against an app you started yourself on an isolated, seeded test database:
//   BASE_URL=http://localhost:3100 E2E_ISOLATED_DB=1 npx playwright test e2e/r1-asha-voice.spec.ts
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { login, say } from "./helpers";

test.skip(!process.env.BASE_URL || process.env.E2E_ISOLATED_DB !== "1", "Set BASE_URL and E2E_ISOLATED_DB=1 (app started on an isolated test database).");

const panel = (page: Page) => page.getByRole("dialog", { name: "Voice assistant" });
const PATIENT_20 = "ws-padma-pat-19"; // Lakshmi is #1, workspace patient k is #(k+1)
const UNAUTHORIZED = "ws-padma-pat-26";

/** Server truth: ids of every record on the patient's overview (fresh authenticated request, no client state). */
async function recordIds(page: Page, patientId: string) {
  const res = await page.request.get(`/patients/${patientId}`);
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain("Health records"); // the overview itself, not a login page
  return [...new Set([...html.matchAll(new RegExp(`href="/patients/${patientId}/records/([^"/?#]+)"`, "g"))].map((m) => m[1]))].sort();
}

/** Every record-creation request the browser sends, for any patient. */
function trackRecordPosts(page: Page) {
  const posts: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() === "POST" && /^\/api\/care\/patients\/[^/]+\/records$/.test(path)) posts.push(path);
  });
  return posts;
}

/** Padma's preferred language is Telugu; replies follow the panel language, so tests pick it explicitly. */
async function panelLang(page: Page, native: "English" | "हिन्दी" | "తెలుగు") {
  if (!(await panel(page).isVisible())) await page.getByRole("button", { name: "Open voice assistant" }).click();
  await panel(page).getByRole("group", { name: "Assistant language" }).getByRole("button", { name: native }).click();
}

async function padma(page: Page, native: "English" | "हिन्दी" | "తెలుగు" = "English") {
  await login(page, "padma.asha@sushra.in", "ASHA worker");
  await panelLang(page, native);
}

async function asPadmaOnPatient20(page: Page) {
  await padma(page);
  await say(page, "select patient 20");
  await page.waitForURL(`**/patients/${PATIENT_20}`);
  await expect(page.getByTestId("active-patient-number")).toHaveText("#20");
  await expect(panel(page).getByTestId("panel-active-patient")).toContainText("#20");
}

test("Padma selects patient 20 and adds a visit: zero writes before Yes, Yes saves exactly once", async ({ page }) => {
  await asPadmaOnPatient20(page);
  const sys = 120 + Math.floor(Math.random() * 40), dia = 70 + Math.floor(Math.random() * 15);
  const bp = `${sys}/${dia} mmHg`;
  const posts = trackRecordPosts(page);
  const before = await recordIds(page, PATIENT_20);

  await say(page, `add visit BP ${sys} over ${dia} weight 63 kg sugar 141 notes advised rest`);
  const card = panel(page).getByTestId("confirm-card").last();
  await expect(card).toContainText(bp);
  await expect(card).toContainText("63 kg");
  await expect(card).toContainText("141 mg/dL");
  expect(posts).toEqual([]); // nothing written before confirmation
  expect(await recordIds(page, PATIENT_20)).toEqual(before);

  const recordsPath = `/api/care/patients/${PATIENT_20}/records`;
  const created = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === recordsPath);
  await panel(page).getByRole("button", { name: /^Yes/ }).last().click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { record } = (await response.json()) as { record: { id: string } };
  await expect(panel(page).getByText(/Saved\. The home visit is now in/)).toBeVisible();
  const afterYes = await recordIds(page, PATIENT_20);
  expect(afterYes.filter((id) => !before.includes(id))).toEqual([record.id]); // exactly one new visit, on this patient
  expect(afterYes).toHaveLength(before.length + 1);

  // The overview lists metadata only; the readings are on the record's own (consent-checked) page.
  const detail = await page.context().newPage();
  expect((await detail.goto(`/patients/${PATIENT_20}/records/${record.id}`))?.status()).toBe(200);
  const reading = (label: string) => detail.getByRole("listitem").filter({ has: detail.getByText(label, { exact: true }) });
  await expect(reading("Blood pressure").getByText(bp, { exact: true })).toBeVisible();
  await expect(reading("Weight").getByText("63 kg", { exact: true })).toBeVisible();
  await expect(reading("Blood sugar").getByText("141 mg/dL (home glucometer)", { exact: true })).toBeVisible();
  await expect(detail.getByText("Notes: advised rest", { exact: true })).toBeVisible();
  await detail.close();

  await say(page, "yes"); // a repeated yes must not save again
  await expect(panel(page).getByText("yes", { exact: true }).last()).toBeVisible();
  await page.waitForTimeout(800);
  expect(posts).toEqual([recordsPath]);
  expect(await recordIds(page, PATIENT_20)).toEqual(afterYes);
});

test("No saves nothing (Telugu)", async ({ page }) => {
  await asPadmaOnPatient20(page);
  const sys = 161 + Math.floor(Math.random() * 30);
  const bp = `${sys}/99 mmHg`;
  const posts = trackRecordPosts(page);
  const before = await recordIds(page, PATIENT_20);
  await say(page, `విజిట్ బీపీ ${sys} బై 99`);
  await expect(panel(page).getByTestId("confirm-card").last()).toContainText(bp);
  await panel(page).getByRole("button", { name: /^No/ }).last().click();
  await expect(panel(page).getByText("Okay, cancelled. Nothing was changed.").last()).toBeVisible();
  expect(posts).toEqual([]);
  expect(await recordIds(page, PATIENT_20)).toEqual(before);
});

test("unauthorized patient is denied (page, API and voice)", async ({ page }) => {
  await padma(page);
  expect((await page.request.get(`/patients/${UNAUTHORIZED}`)).status()).toBe(404);
  const post = await page.request.post(`/api/care/patients/${UNAUTHORIZED}/records`, { headers: { "content-type": "application/json", "x-sv-channel": "VOICE" }, data: { kind: "HOME_VISIT", weightKg: 60 } });
  expect(post.status()).toBe(404);
  const rem = await page.request.post("/api/reminders", { headers: { "content-type": "application/json" }, data: { title: "x", dueAt: new Date(Date.now() + 864e5).toISOString(), patientId: UNAUTHORIZED } });
  expect(rem.status()).toBe(404);
  await say(page, "choose patient Meena");
  await expect(panel(page).getByText(/couldn't find a patient called/)).toBeVisible();
  // Doctors' clinical entries stay screen-only
  await page.context().clearCookies();
  await login(page, "dr.srinivas@sushra.in", "Doctor");
  const doc = await page.request.post(`/api/care/patients/${PATIENT_20}/records`, { headers: { "content-type": "application/json", "x-sv-channel": "VOICE" }, data: { kind: "HOME_VISIT", weightKg: 60 } });
  expect([403, 404]).toContain(doc.status());
});

test("ambiguous name asks instead of guessing", async ({ page }) => {
  await login(page, "padma.asha@sushra.in", "ASHA worker");
  await page.goto("/patients"); // full page load resets the panel language, so choose it afterwards
  await panelLang(page, "हिन्दी");
  await say(page, "सुनीता नाम की मरीज़ चुनो");
  await expect(panel(page).getByText(/इस नाम के 2 मरीज़ हैं/)).toBeVisible();
  expect(page.url()).toMatch(/\/patients$/);
});

test("reminder: confirm resolved date/time/patient, then it shows on the dashboard", async ({ page }) => {
  await asPadmaOnPatient20(page);
  const title = `check BP ${Date.now() % 100000}`;
  await say(page, `remind me tomorrow at 10 am to ${title}`);
  const card = panel(page).getByTestId("confirm-card").last();
  await expect(card).toContainText("10:00");
  await expect(card).toContainText(title);
  await expect(card).toContainText("Patient:");
  await panel(page).getByRole("button", { name: /^Yes/ }).last().click();
  await expect(panel(page).getByText(/Reminder saved for/)).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByTestId("reminders-card").getByText(title)).toBeVisible();
  await expect(page.getByTestId("reminders-card")).toContainText("Overdue"); // seeded overdue reminder
});

test("latency: transcript → confirmation card, 20 runs (target < 4 s)", async ({ page }) => {
  test.setTimeout(180_000);
  await asPadmaOnPatient20(page);
  const box = page.getByLabel("Type a command for the assistant");
  const times: number[] = [];
  for (let i = 0; i < 20; i++) {
    const before = await panel(page).getByTestId("confirm-card").count();
    await box.fill(`add visit BP ${120 + i} over 80 weight 6${i % 10} kg sugar 14${i % 10}`);
    const t0 = Date.now();
    await box.press("Enter");
    await expect(panel(page).getByTestId("confirm-card")).toHaveCount(before + 1, { timeout: 10_000 });
    times.push(Date.now() - t0);
    await panel(page).getByRole("button", { name: /^No/ }).last().click();
    await expect(panel(page).getByText("Okay, cancelled. Nothing was changed.").last()).toBeVisible();
  }
  const sorted = [...times].sort((a, b) => a - b);
  const median = (sorted[9] + sorted[10]) / 2, max = sorted[19];
  console.log(`transcript→confirmation latency over 20 runs: median ${median} ms, max ${max} ms`);
  mkdirSync("e2e-results", { recursive: true });
  writeFileSync("e2e-results/r1-latency.json", JSON.stringify({ runs: times, median, max }, null, 2));
  expect(max).toBeLessThan(4000);
});
