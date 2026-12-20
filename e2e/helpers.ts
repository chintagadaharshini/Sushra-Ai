import type { Page } from "@playwright/test";
import type { Lang } from "../src/lib/domain";
import { MESSAGES, type MessageKey } from "../src/lib/i18n/messages";

/** Matches an interface string in any of the three languages (the app may have been switched). */
export const inAnyLanguage = (key: MessageKey) => new RegExp(`^(${[key, ...MESSAGES[key]].map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})$`);

/** Fixes the interface language of this browser and, unless the test is about it, hides the first-run introduction. */
export async function prepare(page: Page, lang: Lang = "en", onboarding = false) {
  await page.context().addCookies([{ name: "sv_lang", value: lang, url: process.env.BASE_URL ?? "http://localhost:3000" }]);
  if (onboarding) return;
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return key.startsWith("sushra-onboarding:") ? "done" : get.call(this, key);
    };
  });
}

export async function login(page: Page, identifier = "lakshmi@sushra.in", role: "Patient" | "Doctor" | "ASHA worker" = "Patient", password = "Sushra@123") {
  await prepare(page);
  await page.goto("/login");
  await page.getByRole("radio", { name: new RegExp(`^${role}`) }).click();
  await page.getByLabel("Email or mobile number").fill(identifier);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /^Sign in as/ }).click();
  await page.waitForURL("**/dashboard");
}

/** Types a command into the assistant (same pipeline as recognised speech) and waits until it arrives. */
export async function say(page: Page, text: string) {
  const box = page.getByLabel("Type a command for the assistant");
  const panel = page.getByRole("dialog", { name: "Voice assistant" });
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!(await box.isVisible())) await page.getByRole("button", { name: "Open voice assistant" }).click();
    await box.waitFor({ state: "visible" });
    const typed = await box.fill(text, { timeout: 3000 }).then(() => box.press("Enter", { timeout: 3000 })).then(() => true, () => false);
    if (!typed) continue;
    const arrived = await panel.getByText(text, { exact: true }).first().waitFor({ state: "visible", timeout: 4000 }).then(() => true, () => false);
    if (arrived) return;
  }
  await panel.getByText(text, { exact: true }).first().waitFor({ state: "visible" });
}
