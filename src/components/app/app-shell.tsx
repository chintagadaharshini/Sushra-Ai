"use client";
import { useI18n } from "@/lib/i18n/client";
import { msg, type MessageKey } from "@/lib/i18n/messages";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CalendarDays, FileHeart, HelpCircle, Hospital, LayoutDashboard, LogOut, Menu, Search, ShieldCheck, UserRound, X, AArrowUp, Mic, Users, UserPlus, History, LineChart, ClipboardList } from "lucide-react";
import { Logo } from "./logo";
import { LanguageSwitch } from "./language-switch";
import { Onboarding } from "./onboarding";
import { VoiceAssistant } from "@/components/assistant/voice-assistant";
import { useAssistant } from "@/lib/voice/store";
import { LANGS, ROLE_LABEL, type AccountRole, type TextScale } from "@/lib/domain";
import { cn } from "@/lib/utils";

const NAV_BY_ROLE: Record<AccountRole, { href: string; label: MessageKey; icon: typeof LayoutDashboard }[]> = {
  PATIENT: [
    { href: "/dashboard", label: msg("Dashboard"), icon: LayoutDashboard },
    { href: "/records", label: msg("Health Records"), icon: FileHeart },
    { href: "/timeline", label: msg("Health Timeline"), icon: History },
    { href: "/trends", label: msg("Health Trends"), icon: LineChart },
    { href: "/care-plan", label: msg("My Care Plan"), icon: ClipboardList },
    { href: "/facilities", label: msg("Facilities"), icon: Hospital },
    { href: "/appointments", label: msg("Appointments"), icon: CalendarDays },
    { href: "/profile", label: msg("Profile & Preferences"), icon: UserRound },
    { href: "/privacy", label: msg("Privacy & Sharing"), icon: ShieldCheck },
    { href: "/help", label: msg("Help & Voice Guide"), icon: HelpCircle },
  ],
  ADMIN: [
    { href: "/admin", label: msg("Audit log & accounts"), icon: ShieldCheck },
  ],
  DOCTOR: [
    { href: "/dashboard", label: msg("Dashboard"), icon: LayoutDashboard },
    { href: "/patients", label: msg("My Patients"), icon: Users },
    { href: "/facilities", label: msg("Facilities"), icon: Hospital },
    { href: "/profile", label: msg("Profile & Preferences"), icon: UserRound },
    { href: "/privacy", label: msg("Privacy"), icon: ShieldCheck },
    { href: "/help", label: msg("Help & Voice Guide"), icon: HelpCircle },
  ],
  ASHA: [
    { href: "/dashboard", label: msg("Dashboard"), icon: LayoutDashboard },
    { href: "/patients", label: msg("My Patients"), icon: Users },
    { href: "/patients/register", label: msg("Register Patient"), icon: UserPlus },
    { href: "/facilities", label: msg("Facilities"), icon: Hospital },
    { href: "/profile", label: msg("Profile & Preferences"), icon: UserRound },
    { href: "/privacy", label: msg("Privacy"), icon: ShieldCheck },
    { href: "/help", label: msg("Help & Voice Guide"), icon: HelpCircle },
  ],
};

export interface ShellPrefs {
  textScale: TextScale;
  highContrast: boolean;
  voiceResponses: boolean;
}

export function applyDisplayPrefs(p: { textScale?: string; highContrast?: boolean }) {
  const el = document.documentElement;
  if (p.textScale) el.dataset.textScale = p.textScale;
  if (p.highContrast !== undefined) el.dataset.contrast = p.highContrast ? "high" : "normal";
}

export function AppShell({ user, prefs, children }: { user: { id: string; displayName: string; fullName: string; role: AccountRole }; prefs: ShellPrefs; children: React.ReactNode }) {
  const { tr, tx, uiLang } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [q, setQ] = useState("");
  const { setPathname, setVoiceOn, setOpen, setRole } = useAssistant();
  const NAV = NAV_BY_ROLE[user.role];

  // Initial preferences (once per session)
  useEffect(() => {
    applyDisplayPrefs(prefs);
    if (user.role !== "ADMIN") setRole(user.role);
    setVoiceOn(prefs.voiceResponses);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The assistant and the website have separate languages. The assistant starts in the website's
  // language; once the person picks one in the assistant, it is remembered (per account on this
  // device) and neither switch affects the other.
  useEffect(() => {
    const key = `sushra-assistant-lang:${user.id}`;
    let saved: string | null = null;
    try { saved = localStorage.getItem(key); } catch { /* storage blocked: chosen again next time */ }
    const lang = LANGS.find((l) => l === saved);
    useAssistant.setState(lang ? { lang, langChosen: true } : { langChosen: false });
    return useAssistant.subscribe((s, prev) => {
      if (!s.langChosen || (s.lang === prev.lang && prev.langChosen)) return;
      try { localStorage.setItem(key, s.lang); } catch { /* as above */ }
    });
  }, [user.id]);
  useEffect(() => {
    if (!useAssistant.getState().langChosen) useAssistant.setState({ lang: uiLang });
  }, [uiLang, user.id]);

  useEffect(() => {
    setPathname(pathname);
    setMobileOpen(false);
  }, [pathname, setPathname]);

  const cycleText = () => {
    const order: TextScale[] = ["normal", "large", "xlarge"];
    const cur = (document.documentElement.dataset.textScale as TextScale) || "normal";
    applyDisplayPrefs({ textScale: order[(order.indexOf(cur) + 1) % order.length] });
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    useAssistant.getState().clearConversation();
    router.push("/login");
    router.refresh();
  };

  const nav = (
    <nav aria-label={tr("Main")} className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || (pathname.startsWith(href + "/") && !NAV.some((n) => n.href !== href && n.href.startsWith(href + "/") && pathname.startsWith(n.href)));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3.5 py-3 text-[0.95rem] font-semibold transition-colors",
              active ? "bg-brand-600 text-white shadow-soft" : "text-ink-soft hover:bg-cream",
            )}
          >
            <Icon className="size-5" aria-hidden />
            {tr(label)}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh">
      <div className="flex">
        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-dvh w-68 shrink-0 flex-col border-r border-line bg-white/70 px-4 py-5 backdrop-blur lg:flex">
          <Link href="/dashboard" className="mb-7 px-2"><Logo /></Link>
          {nav}
          <div className="mt-auto rounded-2xl bg-gradient-to-br from-brand-50 to-white p-4 ring-1 ring-brand-100">
            <p className="text-sm font-bold text-ink">{tr("Talk instead of tapping")}</p>
            <p className="mt-1 text-xs text-muted">తెలుగు · हिन्दी · English</p>
            <button onClick={() => setOpen(true)} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700 cursor-pointer">
              <Mic className="size-4" aria-hidden /> {tr("Open assistant")}
            </button>
          </div>
        </aside>

        {/* Mobile drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={tr("Navigation")}>
            <button className="absolute inset-0 bg-ink/40" aria-label={tr("Close menu")} onClick={() => setMobileOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-80 max-w-[85vw] overflow-y-auto bg-white p-5 shadow-xl">
              <div className="mb-6 flex items-center justify-between">
                <Logo />
                <button onClick={() => setMobileOpen(false)} aria-label={tr("Close menu")} className="grid size-11 place-items-center rounded-xl hover:bg-cream cursor-pointer"><X /></button>
              </div>
              {nav}
              <button onClick={logout} className="mt-3 flex w-full items-center gap-3 rounded-xl border border-line px-3.5 py-3 text-[0.95rem] font-semibold text-ink-soft hover:bg-cream cursor-pointer sm:hidden">
                <LogOut className="size-5" aria-hidden />{tr("Sign out")}
              </button>
            </div>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-canvas/95 px-3 py-3 sm:gap-3 sm:px-4 backdrop-blur md:px-8">
            <button className="grid size-11 place-items-center rounded-xl border border-line bg-white lg:hidden cursor-pointer" aria-label={tr("Open menu")} onClick={() => setMobileOpen(true)}>
              <Menu />
            </button>
            <form
              role="search"
              className="relative hidden max-w-md flex-1 md:block"
              onSubmit={(e) => {
                e.preventDefault();
                const base = user.role === "PATIENT" ? "/records" : "/patients";
                router.push(`${base}${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
              }}
            >
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-muted" aria-hidden />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label={user.role === "PATIENT" ? tr("Search your health records") : tr("Search your patients")}
                placeholder={user.role === "PATIENT" ? tr("Search records — e.g. cholesterol, CBC…") : tr("Search patients by name, village or Health ID…")}
                className="h-11 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
              />
            </form>
            <div className="ml-auto flex items-center gap-2">
              <LanguageSwitch savePreference={user.role !== "ADMIN"} />
              <button onClick={cycleText} className="grid size-11 place-items-center rounded-xl border border-line bg-white hover:bg-cream cursor-pointer" aria-label={tr("Change text size")} title={tr("Text size")}>
                <AArrowUp className="size-5" />
              </button>
              <div className="hidden items-center gap-2.5 rounded-xl border border-line bg-white py-1 pl-1 pr-3 md:flex">
                <span className="grid size-9 place-items-center rounded-lg bg-brand-100 font-bold text-brand-800" aria-hidden>{user.displayName[0]}</span>
                <span className="leading-tight">
                  <span className="block text-sm font-semibold">{user.displayName}</span>
                  <span className="block text-[0.7rem] font-semibold text-brand-700">{tx(ROLE_LABEL[user.role])}</span>
                </span>
              </div>
              <button onClick={logout} className="hidden size-11 place-items-center rounded-xl border border-line bg-white hover:bg-cream cursor-pointer sm:grid" aria-label={tr("Sign out")} title={tr("Sign out")}>
                <LogOut className="size-5" />
              </button>
            </div>
          </header>
          <main id="main" className="mx-auto w-full max-w-7xl px-4 pb-36 pt-6 md:px-8">
            {children}
          </main>
        </div>
      </div>
      {user.role !== "ADMIN" && <VoiceAssistant userName={user.displayName} />}
      {user.role !== "ADMIN" && <Onboarding userId={user.id} role={user.role} />}
    </div>
  );
}
