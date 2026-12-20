import "server-only";
import { cookies, headers } from "next/headers";
import { getSessionUser } from "@/server/session";
import { LANGS, type Lang } from "../domain";
import { LANG_COOKIE, makeI18n } from "./translate";

const asLang = (v: string | null | undefined) => LANGS.find((l) => l === v);

/** Interface language: chosen on this device → saved preference → the browser's language → English. */
export async function getUiLang(): Promise<Lang> {
  const chosen = asLang((await cookies()).get(LANG_COOKIE)?.value);
  if (chosen) return chosen;
  const saved = asLang((await getSessionUser())?.preferences?.preferredLanguage);
  if (saved) return saved;
  return asLang((await headers()).get("accept-language")?.slice(0, 2).toLowerCase()) ?? "en";
}

export async function getI18n() {
  return makeI18n(await getUiLang());
}
