"use client";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LANG_META, type Lang } from "../domain";
import { LANG_COOKIE, makeI18n, type I18n } from "./translate";

interface I18nClient extends I18n {
  /** Changes the interface language now and remembers it on this device. */
  setUiLang: (l: Lang) => void;
}
const Ctx = createContext<I18nClient>({ ...makeI18n("en"), setUiLang: () => {} });

export function I18nProvider({ initial, children }: { initial: Lang; children: React.ReactNode }) {
  const router = useRouter();
  const [lang, setLang] = useState(initial);
  // The server may pick another language after sign-in (the account's saved preference).
  useEffect(() => setLang(initial), [initial]);
  useEffect(() => {
    document.documentElement.lang = LANG_META[lang].bcp47;
  }, [lang]);
  const setUiLang = useCallback(
    (l: Lang) => {
      document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
      setLang(l);
      router.refresh(); // server-rendered screens follow
    },
    [router],
  );
  const value = useMemo(() => ({ ...makeI18n(lang), setUiLang }), [lang, setUiLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
