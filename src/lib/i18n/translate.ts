// Interface translation (English / Hindi / Telugu). The English text itself is the key, so English
// output can never drift from the code, and a string without a Hindi and Telugu translation is a
// type error (MessageKey). Safe for client and server.
import type { Lang } from "../domain";
import { MESSAGES, PATTERN_KEYS, type MessageKey } from "./messages";

type Vars = (string | number | null | undefined)[];

const fill = (tpl: string, vars: Vars) => tpl.replace(/\{(\d)\}/g, (_, i) => String(vars[Number(i)] ?? ""));

/** Translate a known interface string. `{0}`, `{1}`… are replaced by `vars`. */
export function translate(lang: Lang, key: MessageKey, ...vars: Vars): string {
  return fill(lang === "en" ? key : MESSAGES[key][lang === "hi" ? 0 : 1], vars);
}

const patterns = PATTERN_KEYS.map((key) => ({
  key,
  re: new RegExp(`^${key.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "(.+?)")}$`),
  order: [...key.matchAll(/\{(\d)\}/g)].map((m) => Number(m[1])),
}));

/**
 * Translate text that arrives as data (labels, server messages). Text the app does not know — a
 * doctor's note, a facility name — is returned exactly as written, never machine-translated.
 */
export function translateText(lang: Lang, text: string): string {
  if (lang === "en") return text;
  if (Object.prototype.hasOwnProperty.call(MESSAGES, text)) return translate(lang, text as MessageKey);
  for (const { key, re, order } of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    const vars: string[] = [];
    order.forEach((slot, i) => (vars[slot] = translateText(lang, m[i + 1])));
    return translate(lang, key, ...vars);
  }
  return text;
}

export interface I18n {
  uiLang: Lang;
  /** Known interface string (checked at compile time). */
  tr: (key: MessageKey, ...vars: Vars) => string;
  /** Text that arrives as data; unknown text is returned unchanged. */
  tx: <T extends string | null | undefined>(text: T) => T | string;
}

export function makeI18n(uiLang: Lang): I18n {
  return { uiLang, tr: (key, ...vars) => translate(uiLang, key, ...vars), tx: (text) => (text ? translateText(uiLang, text) : text) };
}

/** Remembers the language chosen on this device (readable by the server for the first render). */
export const LANG_COOKIE = "sv_lang";
