"use client";
import { useI18n } from "@/lib/i18n/client";
import { LANGS, LANG_META, type Lang } from "@/lib/domain";
import { cn } from "@/lib/utils";

/** English / Hindi / Telugu for the whole app. `savePreference` also stores it in the signed-in account. */
export function LanguageSwitch({ savePreference = false, large = false }: { savePreference?: boolean; large?: boolean }) {
  const { uiLang, setUiLang, tr } = useI18n();
  const choose = (l: Lang) => {
    if (l === uiLang) return;
    setUiLang(l);
    // The screen has already changed; if saving fails the choice still holds on this device.
    if (savePreference) void fetch("/api/preferences", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ preferredLanguage: l }) }).catch(() => {});
  };
  return (
    <div role="group" aria-label={tr("Language")} className={cn("flex shrink-0 items-center rounded-xl border border-line bg-white p-1", large && "grid grid-cols-3 gap-2 border-0 p-0")}>
      {LANGS.map((l) => (
        <button key={l} type="button" onClick={() => choose(l)} aria-pressed={uiLang === l} aria-label={large ? LANG_META[l].native : `${LANG_META[l].short} ${LANG_META[l].native}`} lang={LANG_META[l].bcp47}
          className={cn("h-9 min-w-10 rounded-lg px-2 text-sm font-bold cursor-pointer", large && "h-14 border border-line text-base", uiLang === l ? "bg-brand-600 text-white" : "text-ink-soft hover:bg-cream")}>
          {large ? LANG_META[l].native : LANG_META[l].short}
        </button>
      ))}
    </div>
  );
}
