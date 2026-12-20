import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/noto-sans-telugu/400.css";
import "@fontsource/noto-sans-telugu/600.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/600.css";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n/client";
import { getI18n } from "@/lib/i18n/server";
import { LANG_META } from "@/lib/domain";

export const metadata: Metadata = {
  title: { default: "Sushra AI — voice-first digital health", template: "%s · Sushra AI" },
  description: "Manage your health records, reports and care by voice in Telugu, Hindi and English. For patients, doctors and ASHA workers.",
};

export const viewport: Viewport = { themeColor: "#1559d1", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { uiLang, tr } = await getI18n();
  return (
    <html lang={LANG_META[uiLang].bcp47}>
      <body className="min-h-dvh bg-canvas font-sans text-ink">
        <a href="#main" className="skip-link">{tr("Skip to main content")}</a>
        <I18nProvider initial={uiLang}>{children}</I18nProvider>
      </body>
    </html>
  );
}
