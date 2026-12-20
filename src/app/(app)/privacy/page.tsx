"use client";
import { useI18n } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/messages";
import { TemporarySharing } from "@/components/temporary-sharing";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BadgeCheck, ExternalLink, HeartHandshake, Mic, Search, ServerCog, ShieldCheck, ShieldOff, Sparkles, Stethoscope, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { useAssistant } from "@/lib/voice/store";
import { cityName, consentIsActive, formatDate } from "@/lib/domain";
import { cn } from "@/lib/utils";

interface Consent { id: string; purpose: string; scope: string; grantedTo: string; grantedToUserId: string | null; status: string; createdAt: string; expiresAt: string | null }
interface Person { userId: string; role: "DOCTOR" | "ASHA"; name: string; detail: string; city: string; verified: boolean; verification: string }
interface Status { abdmCredentialsPresent: boolean; liveAbdmConnected: boolean; note: string; llmConfigured: boolean }

const PURPOSE: Record<string, string> = { CARE_ACCESS: msg("Care team access"), SHARE_WITH_FACILITY: msg("Shared with a facility"), AI_REPORT_EXPLANATION: msg("AI wording for report explanations") };

function VoiceAndData() {
  const { tr } = useI18n();
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Mic className="size-5" aria-hidden />{tr("Voice & data handling")}</CardTitle></CardHeader>
      <CardContent>
        <ul className="space-y-2.5 text-[0.95rem]">
          {[
            msg("The microphone turns on only when you press the mic button, and a green indicator shows while it listens."),
            msg("Raw audio is not stored. Speech is converted to text by the browser's speech service or, in Studio voice, by Sarvam AI."),
            msg("Conversations stay in this browser tab and are cleared when you close the assistant or reload."),
            msg("The activity log stores which action happened (for example, ‘opened a record by voice’), never what you said."),
            msg("Every change asks for your confirmation first. Consents, registrations and clinical notes can only be submitted on screen."),
            msg("The assistant refuses passwords, OTPs, Aadhaar numbers and ABHA credentials."),
            msg("Report explanations are for understanding only. They are not a diagnosis or treatment advice."),
          ].map((t) => (
            <li key={t} className="flex gap-2"><ShieldCheck className="mt-0.5 size-4.5 shrink-0 text-brand-600" aria-hidden />{tr(t)}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function IntegrationCard({ status }: { status: Status | null }) {
  const { tr, tx } = useI18n();
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><ServerCog className="size-5" aria-hidden />ABDM / ABHA</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-[0.95rem]">
        <div className="flex flex-wrap gap-2">
          <Badge tone={status?.liveAbdmConnected ? "brand" : "neutral"}>{status?.liveAbdmConnected ? tr("ABDM: connected") : tr("ABDM: not linked yet")}</Badge>
          <Badge tone={status?.llmConfigured ? "brand" : "neutral"}>{status?.llmConfigured ? tr("AI wording: available") : tr("AI wording: off")}</Badge>
        </div>
        <p className="text-ink-soft">{tx(status?.note)}</p>
        <p className="text-ink-soft">{tr("Sushra AI is an independent app. It is not an official government service. To create or manage your ABHA, use the official ABDM channels:")}</p>
        <div className="flex flex-col gap-1.5 text-sm font-semibold">
          <a className="inline-flex items-center gap-1 text-brand-700 hover:underline" href="https://abha.abdm.gov.in" target="_blank" rel="noreferrer">abha.abdm.gov.in <ExternalLink className="size-3.5" /></a>
          <a className="inline-flex items-center gap-1 text-brand-700 hover:underline" href="https://abdm.gov.in" target="_blank" rel="noreferrer">abdm.gov.in <ExternalLink className="size-3.5" /></a>
        </div>
      </CardContent>
    </Card>
  );
}

function CareTeamSharing({ consents, reload }: { consents: Consent[]; reload: () => void }) {
  const { tr, uiLang, tx } = useI18n();
  const [people, setPeople] = useState<Person[]>([]);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"DOCTOR" | "ASHA">("DOCTOR");
  const [pick, setPick] = useState<string>("");
  const [days, setDays] = useState("90");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    fetch("/api/care/directory").then((r) => r.json()).then((d) => setPeople(d.people ?? []));
  }, []);
  const active = consents.filter((c) => c.purpose === "CARE_ACCESS" && consentIsActive(c));
  const filtered = useMemo(
    () => people.filter((p) => p.role === kind && !active.some((a) => a.grantedToUserId === p.userId) && `${p.name} ${p.detail} ${p.city}`.toLowerCase().includes(q.toLowerCase())),
    [people, kind, q, active],
  );
  const share = async () => {
    setNotice(null);
    const res = await fetch("/api/consents", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "share", granteeUserId: pick, days: Number(days) }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setNotice({ ok: false, text: d.error ?? tr("Could not share") });
    setNotice({ ok: true, text: tr("Shared. They can now see your records.") });
    setPick("");
    reload();
  };
  const revoke = async (id: string) => {
    await fetch("/api/consents", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "revoke", id }) });
    reload();
  };

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2"><HeartHandshake className="size-5 text-brand-600" aria-hidden />{tr("My care team")}</CardTitle>
          <p className="text-sm text-muted">{tr("Only people you choose can see your records. You can stop sharing at any time.")}</p>
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-bold text-ink-soft">{tr("Currently sharing with")}</p>
          {active.length === 0 && <p className="rounded-xl bg-canvas p-4 text-sm text-muted">{tr("No one yet.")}</p>}
          <ul className="space-y-2" data-testid="care-team">
            {active.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3.5">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{c.grantedTo}</p>
                  <p className="text-sm text-muted">{tx(c.scope)} · {c.expiresAt ? tr("until {0}", formatDate(c.expiresAt, uiLang)) : tr("until you revoke")}</p>
                </div>
                <Button size="sm" variant="danger" onClick={() => revoke(c.id)}><ShieldOff />{tr("Stop sharing")}</Button>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-line bg-canvas p-4">
          <p className="mb-3 text-sm font-bold text-ink-soft">{tr("Share with a doctor or ASHA worker")}</p>
          <div role="tablist" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-white p-1 text-sm font-bold">
            {(["DOCTOR", "ASHA"] as const).map((k) => (
              <button key={k} role="tab" aria-selected={kind === k} onClick={() => { setKind(k); setPick(""); }} className={cn("flex h-9 items-center justify-center gap-1.5 rounded-lg cursor-pointer", kind === k ? "bg-ink text-white" : "text-muted")}>
                {k === "DOCTOR" ? <Stethoscope className="size-4" /> : <HeartHandshake className="size-4" />}{k === "DOCTOR" ? tr("Doctor") : tr("ASHA worker")}
              </button>
            ))}
          </div>
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search by name, hospital, village or city")} className="pl-9" aria-label={tr("Search care providers")} />
          </div>
          {filtered.length === 0 && <p className="p-3 text-sm text-muted">{tr("No matches.")}</p>}
          <ul className={cn("max-h-56 space-y-1.5 overflow-y-auto", filtered.length === 0 && "hidden")} role="listbox" aria-label={tr("Care providers")}>
            {filtered.map((p) => (
              <li key={p.userId} role="presentation">
                <button role="option" aria-selected={pick === p.userId} onClick={() => setPick(p.userId)} className={cn("w-full rounded-xl border p-3 text-left cursor-pointer", pick === p.userId ? "border-brand-500 bg-brand-50" : "border-line bg-white hover:border-brand-300")}>
                  <span className="flex items-center gap-1.5 font-semibold">{p.name}{p.verified && <BadgeCheck className="size-4 text-brand-600" aria-label={tr("Verified")} />}</span>
                  {!p.verified && <span className="block text-xs font-semibold text-amber-700" data-testid="provider-verification">{tx(p.verification)} — {tr("identity not checked by Sushra AI")}</span>}
                  <span className="block text-sm text-muted">{p.detail.split(" · ").map((x) => tx(x)).join(" · ")} · {cityName(p.city, uiLang)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="flex-1"><Label htmlFor="days">{tr("For how long")}</Label><Select id="days" value={days} onChange={(e) => setDays(e.target.value)}><option value="30">{tr("1 month")}</option><option value="90">{tr("3 months")}</option><option value="180">{tr("6 months")}</option><option value="365">{tr("1 year")}</option></Select></div>
            <Button variant="brand" disabled={!pick} onClick={share}><UserPlus />{tr("Share records")}</Button>
          </div>
          {notice && <p role="status" className={cn("mt-2 text-sm font-semibold", notice.ok ? "text-brand-700" : "text-bad")}>{tx(notice.text)}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function PrivacyPage() {
  const { tr, tx, uiLang } = useI18n();
  const role = useAssistant((s) => s.role);
  const [consents, setConsents] = useState<Consent[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  const load = useCallback(() => {
    if (useAssistant.getState().role === "PATIENT") fetch("/api/consents").then((r) => (r.ok ? r.json() : { consents: [] })).then((d) => setConsents(d.consents ?? []));
    fetch("/api/integration/status").then((r) => r.json()).then(setStatus);
  }, []);
  useEffect(load, [load, role]);

  const act = async (body: object) => {
    await fetch("/api/consents", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    load();
  };
  const aiGranted = consents.some((c) => c.purpose === "AI_REPORT_EXPLANATION" && consentIsActive(c));
  const other = consents.filter((c) => c.purpose !== "CARE_ACCESS");

  return (
    <div>
      <PageHeader title={role === "PATIENT" ? tr("Privacy & sharing") : tr("Privacy")} subtitle={role === "PATIENT" ? tr("Decide who can see your health records, and how your data is handled.") : tr("How patient data and voice are handled in your workspace.")} />
      {role === "PATIENT" && <TemporarySharing />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {role === "PATIENT" && <CareTeamSharing consents={consents} reload={load} />}
        {role !== "PATIENT" && (
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>{tr("Your responsibilities")}</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-2 text-[0.95rem]">
                <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4.5 shrink-0 text-brand-600" />{tr("You can see a patient's records only while they share them with you. Access ends automatically when it expires or the patient stops sharing.")}</li>
                <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4.5 shrink-0 text-brand-600" />{tr("Every record you open and every note you add is logged.")}</li>
                <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4.5 shrink-0 text-brand-600" />{tr("Never record Aadhaar, OTPs or other ID numbers in notes.")}</li>
              </ul>
            </CardContent>
          </Card>
        )}
        <VoiceAndData />
        <IntegrationCard status={status} />
        {role === "PATIENT" && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>{tr("Other consents")}</CardTitle>
              {!aiGranted && status?.llmConfigured && (
                <Button variant="soft" size="sm" onClick={() => act({ action: "grant", purpose: "AI_REPORT_EXPLANATION" })}><Sparkles />{tr("Allow AI wording for explanations")}</Button>
              )}
            </CardHeader>
            <CardContent>
              {other.length === 0 && <p className="text-sm text-muted">{tr("None.")}</p>}
              <ul className="space-y-2.5">
                {other.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{tx(PURPOSE[c.purpose]) ?? c.purpose} <Badge tone={consentIsActive(c) ? "brand" : "neutral"} className="ml-1" data-testid="consent-state">{consentIsActive(c) ? tr("Active") : c.status === "GRANTED" ? tr("Expired") : tr("Revoked")}</Badge></p>
                      <p className="text-sm text-muted">{tx(c.scope)} · {tx(c.grantedTo)} · {tr("since {0}", formatDate(c.createdAt, uiLang))}{c.expiresAt ? tr(" · until {0}", formatDate(c.expiresAt, uiLang)) : ""}</p>
                    </div>
                    {consentIsActive(c) && <Button size="sm" variant="danger" onClick={() => act({ action: "revoke", id: c.id })}><ShieldOff />{tr("Revoke")}</Button>}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
