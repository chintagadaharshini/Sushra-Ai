// R5: Telugu and Hindi on every screen, speech in the chosen language, a 360 px phone, accessibility, introduction.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { MESSAGES } from "../src/lib/i18n/messages";
import { LANG_META, LANGS, type Lang } from "../src/lib/domain";
import { login, prepare } from "./helpers";

test.use({ viewport: { width: 360, height: 740 }, actionTimeout: 10_000 });

const ENGLISH = Object.entries(MESSAGES).filter(([en, [hi, te]]) => /[A-Za-z]{3,}/.test(en) && en !== hi && en !== te && !en.includes("{")).map(([en]) => en.trim());

async function signIn(page: Page, who: "patient" | "asha" | "doctor" | "admin") {
  if (who === "admin") {
    const res = await page.request.post("/api/auth/login", { data: { identifier: "admin@sushra.in", password: "Sushra@123", role: "ADMIN" }, headers: { origin: process.env.BASE_URL ?? "http://localhost:3000" } });
    expect(res.ok()).toBe(true);
    return;
  }
  const account = { patient: ["lakshmi@sushra.in", "Patient"], asha: ["padma.asha@sushra.in", "ASHA worker"], doctor: ["dr.srinivas@sushra.in", "Doctor"] } as const;
  await login(page, account[who][0], account[who][1]);
}

/** Every screen of a role, including one real record and one real patient. */
async function screens(page: Page, who: "patient" | "asha" | "doctor" | "admin"): Promise<string[]> {
  const common = ["/dashboard", "/facilities", "/profile", "/privacy", "/help"];
  const first = async (url: string, pattern: RegExp) => {
    await page.goto(url);
    await settled(page);
    const hrefs = await page.locator("main a").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    return [...new Set(hrefs.filter((h) => pattern.test(h)))];
  };
  if (who === "admin") return ["/admin"];
  if (who === "patient") {
    const records = await first("/records", /^\/records\/(?!upload)[^/?]+$/);
    return [...common, "/records", "/records/upload", "/timeline", "/trends", "/appointments", "/care-plan", ...records];
  }
  const [patient] = await first("/patients", /^\/patients\/(?!register)[^/?]+$/);
  const records = await first(patient, /^\/patients\/[^/]+\/records\/[^/?]+$/);
  return [...common, "/patients", ...(who === "asha" ? ["/patients/register"] : []), patient, `${patient}/timeline`, ...records.slice(0, 1)];
}

async function settled(page: Page) {
  // Some refused requests never count as finished, so this wait is limited.
  await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
  await expect(page.locator("main")).toBeVisible();
}

/** Elements that stick out of the screen, and tables or boxes that must be dragged sideways. */
const sideways = (page: Page) =>
  page.evaluate(() => {
    const bad: string[] = [];
    const d = document.documentElement;
    if (d.scrollWidth > d.clientWidth) bad.push(`page ${d.scrollWidth}px`);
    for (const el of document.querySelectorAll<HTMLElement>("main *")) {
      const s = getComputedStyle(el);
      if (/(auto|scroll)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) bad.push(`${el.tagName}.${el.className}`.slice(0, 90));
    }
    return bad;
  });

const englishLeft = (page: Page) =>
  page.evaluate((known) => {
    const set = new Set(known);
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const t = walk.currentNode.textContent!.trim();
      const p = walk.currentNode.parentElement!;
      if (set.has(t) && !p.closest("script,style,[lang^=en],[data-original]") && p.getClientRects().length) out.push(t);
    }
    for (const el of document.querySelectorAll("[aria-label],[placeholder]")) for (const a of ["aria-label", "placeholder"]) if (set.has(el.getAttribute(a) ?? "")) out.push(`${a}: ${el.getAttribute(a)}`);
    return [...new Set(out)];
  }, ENGLISH);

async function check(page: Page, urls: string[], lang: Lang) {
  const problems: string[] = [];
  for (const url of urls) {
    await page.goto(url);
    await settled(page);
    expect(await page.locator("html").getAttribute("lang")).toBe(LANG_META[lang].bcp47);
    for (const p of await sideways(page)) problems.push(`${lang} ${url} scrolls sideways: ${p}`);
    if (lang !== "en") for (const p of await englishLeft(page)) problems.push(`${lang} ${url} English: ${p}`);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    for (const v of violations) problems.push(`${lang} ${url} axe ${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.html.slice(0, 90)}`).join(" | ")}`);
  }
  expect(problems).toEqual([]);
}

for (const lang of LANGS) {
  test(`${lang}: public screens fit 360 px, are translated and accessible`, async ({ page }) => {
    await prepare(page, lang);
    await check(page, ["/", "/login", "/register", "/share"], lang);
  });
  for (const who of ["patient", "asha", "doctor", "admin"] as const) {
    test(`${lang}: ${who} screens fit 360 px, are translated and accessible`, async ({ page }) => {
      test.setTimeout(240_000);
      await signIn(page, who);
      const urls = await screens(page, who);
      await prepare(page, lang);
      await check(page, urls, lang);
    });
  }
}

test("a patient switches to Telugu, hears the key result in Telugu, and the choice is kept", async ({ page }) => {
  const spoken: { lang: string; text: string }[] = [];
  await page.route("**/api/voice-agent/status", (r) => r.fulfill({ json: { available: true, reason: null } }));
  await page.route("**/api/tts", async (r) => {
    spoken.push(r.request().postDataJSON());
    await r.fulfill({ status: 503, json: { error: "unavailable" } });
  });
  await login(page);
  await page.getByRole("banner").getByRole("button", { name: /తెలుగు/ }).click();
  await expect(page.getByRole("heading", { name: "ఈరోజు మీకు ముఖ్యమైనది" })).toBeVisible();
  await page.getByTestId("key-alert").getByTestId("read-aloud").click();
  await expect.poll(() => spoken.length).toBeGreaterThan(0);
  expect(spoken[0].lang).toBe("te");
  expect(spoken[0].text).toMatch(/[\u0C00-\u0C7F]/);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "te-IN");
  await expect.poll(async () => (await (await page.request.get("/api/preferences")).json()).preferences?.preferredLanguage ?? "te").toBe("te");
  await page.getByRole("banner").getByRole("button", { name: /English/ }).click();
  await expect(page.getByRole("heading", { name: "Important for you today" })).toBeVisible();
});

test("an ASHA worker hears the alert in Hindi after saving a high reading", async ({ page }) => {
  const spoken: { lang: string; text: string }[] = [];
  await page.route("**/api/voice-agent/status", (r) => r.fulfill({ json: { available: true, reason: null } }));
  await page.route("**/api/tts", async (r) => {
    spoken.push(r.request().postDataJSON());
    await r.fulfill({ status: 503, json: { error: "unavailable" } });
  });
  await signIn(page, "asha");
  const urls = await screens(page, "asha");
  await prepare(page, "hi");
  await page.goto(urls.find((u) => /^\/patients\/(?!register)[^/]+$/.test(u))!);
  await page.getByLabel("BP — ऊपर वाला").fill("185");
  await page.getByLabel("BP — नीचे वाला").fill("115");
  await page.getByRole("button", { name: "विज़िट सेव करें" }).click();
  await expect(page.getByRole("status").filter({ hasText: "108" })).toBeVisible();
  await expect.poll(() => spoken.map((s) => s.lang)).toContain("hi");
  expect(spoken.map((s) => s.text).join(" ")).toContain("108");
});

test("the introduction opens once, has at most five steps, speaks Telugu and can be replayed", async ({ page }) => {
  await prepare(page, "en", true);
  await page.goto("/login");
  await page.getByLabel("Email or mobile number").fill("ravi@sushra.in");
  await page.getByLabel("Password").fill("Sushra@123");
  await page.getByRole("button", { name: /^Sign in as/ }).click();
  const tour = page.getByTestId("onboarding");
  await expect(tour).toBeVisible();
  await expect(tour.getByText("Step 1 of 5")).toBeVisible();
  await tour.getByRole("button", { name: "తెలుగు" }).click();
  await expect(tour.getByRole("heading", { name: "మీ భాషను ఎంచుకోండి" })).toBeVisible();
  for (let i = 0; i < 4; i++) await tour.getByRole("button", { name: "తర్వాత" }).click();
  expect(await sideways(page)).toEqual([]);
  await tour.getByRole("button", { name: "ప్రారంభించండి" }).click();
  await expect(tour).toBeHidden();
  await page.reload();
  await settled(page);
  await expect(tour).toBeHidden();
  await page.goto("/help");
  await page.getByRole("button", { name: "పరిచయం మళ్ళీ చూపించు" }).click();
  await expect(tour).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).toBeHidden();
});

for (const [lang, command, label] of [["te", "నా హెల్త్ రికార్డ్స్ చూపించు", "Telugu"], ["hi", "मेरे हेल्थ रिकॉर्ड दिखाओ", "Hindi"]] as const) {
  test(`the assistant stays open while typing in ${label} and shows its reply`, async ({ page }) => {
    await login(page);
    await prepare(page, lang);
    await page.reload();
    await page.getByRole("button", { name: MESSAGES["Open voice assistant"][lang === "hi" ? 0 : 1] }).click();
    const panel = page.locator("[data-assistant-panel]");
    const box = panel.getByRole("textbox");
    await box.click();
    await expect(panel).toBeVisible();
    await box.fill(command);
    await box.press("Enter");
    await page.waitForURL("**/records");
    await expect(panel.getByText(command, { exact: true })).toBeVisible();
  });
}

test("the assistant and the website have separate languages", async ({ page }) => {
  await login(page);
  const html = page.locator("html");
  const panel = page.locator("[data-assistant-panel]");
  const site = (name: RegExp) => page.getByRole("banner").getByRole("button", { name }).click();
  const assistant = (name: string) => panel.getByRole("button", { name, exact: true });

  // Until a language is picked in the assistant, it starts in the website's language.
  await site(/తెలుగు/);
  await expect(html).toHaveAttribute("lang", "te-IN");
  await page.getByRole("button", { name: MESSAGES["Open voice assistant"][1] }).click();
  await expect(assistant("తెలుగు")).toHaveAttribute("aria-pressed", "true");

  // Tapped in the assistant: the website stays in Telugu.
  await assistant("हिन्दी").click();
  await expect(assistant("हिन्दी")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1000);
  await expect(html).toHaveAttribute("lang", "te-IN");

  // Spoken or typed "switch to English": also only the assistant.
  await panel.getByRole("textbox").fill("Switch to English");
  await panel.getByRole("textbox").press("Enter");
  await expect(assistant("English")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1000);
  await expect(html).toHaveAttribute("lang", "te-IN");

  // Both are kept after a reload, and the website switch leaves the assistant alone.
  await page.reload();
  await page.getByRole("button", { name: MESSAGES["Open voice assistant"][1] }).click();
  await expect(assistant("English")).toHaveAttribute("aria-pressed", "true");
  await panel.getByRole("button", { name: MESSAGES["Minimise assistant"][1] }).click();
  await site(/हिन्दी/);
  await expect(html).toHaveAttribute("lang", "hi-IN");
  await page.getByRole("button", { name: MESSAGES["Open voice assistant"][0] }).click();
  await expect(assistant("English")).toHaveAttribute("aria-pressed", "true");
});
