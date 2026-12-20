"use client";
import { useI18n } from "@/lib/i18n/client";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { LANG_META, ROLE_LABEL, type AccountRole } from "@/lib/domain";
import { activityLabel } from "@/lib/activity";

interface Ev { id: string; time: string; user: string; role: AccountRole; action: string; entity: string | null; channel: string; outcome: "SUCCESS" | "DENIED" | "FAILED" }

export function AuditLogTable() {
  const { tr, tx, uiLang } = useI18n();
  const [rows, setRows] = useState<Ev[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [outcome, setOutcome] = useState("");
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (cursor?: string) => {
    setBusy(true); setError(null);
    const p = new URLSearchParams({ limit: "25" });
    if (outcome) p.set("outcome", outcome);
    if (role) p.set("role", role);
    if (cursor) p.set("cursor", cursor);
    const res = await fetch(`/api/admin/audit?${p}`);
    if (!res.ok) { setError(res.status === 429 ? tr("Too many requests. Please wait a moment.") : tr("Could not load the audit log.")); setBusy(false); return; }
    const d = await res.json();
    setRows((r) => (cursor ? [...r, ...d.events] : d.events));
    setNext(d.nextCursor); setBusy(false);
  }, [outcome, role]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">{tr("Outcome")}
          <Select value={outcome} onChange={(e) => setOutcome(e.target.value)} className="mt-1"><option value="">{tr("All")}</option><option value="SUCCESS">{tr("Success")}</option><option value="DENIED">{tr("Denied")}</option><option value="FAILED">{tr("Failed")}</option></Select>
        </label>
        <label className="text-sm font-semibold">{tr("User type")}
          <Select value={role} onChange={(e) => setRole(e.target.value)} className="mt-1"><option value="">{tr("All")}</option><option value="PATIENT">{tr("Patient")}</option><option value="DOCTOR">{tr("Doctor")}</option><option value="ASHA">{tr("ASHA worker")}</option><option value="ADMIN">{tr("Administrator")}</option></Select>
        </label>
        <Button type="button" variant="outline" onClick={() => load()} disabled={busy}>{tr("Refresh")}</Button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm text-bad">{error}</p>}
      <div className="sm:overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="max-sm:sr-only"><tr className="border-b border-line text-muted"><th className="py-2 pr-3">{tr("Time")}</th><th className="pr-3">{tr("User")}</th><th className="pr-3">{tr("Action")}</th><th className="pr-3">{tr("Where")}</th><th>{tr("Outcome")}</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} className="border-b border-line/60 align-top max-sm:block max-sm:py-3 [&>td]:max-sm:block">
                <td className="whitespace-nowrap sm:py-2 sm:pr-3">{new Date(e.time).toLocaleString(LANG_META[uiLang].bcp47)}</td>
                <td className="pr-3">{e.user} <span className="text-muted">({tx(ROLE_LABEL[e.role]) ?? e.role})</span></td>
                <td className="pr-3"><span className="font-mono text-xs break-all">{e.action}</span><br /><span className="text-muted">{tx(activityLabel(e.action))}</span></td>
                <td className="pr-3 text-muted">{e.entity ?? "—"} · {e.channel}</td>
                <td><Badge tone={e.outcome === "SUCCESS" ? "brand" : e.outcome === "DENIED" ? "warn" : "bad"}>{tx(e.outcome)}</Badge></td>
              </tr>
            ))}
            {!rows.length && !busy && <tr><td colSpan={5} className="py-6 text-center text-muted">{tr("No events match.")}</td></tr>}
          </tbody>
        </table>
      </div>
      {next && <Button type="button" variant="outline" onClick={() => load(next)} disabled={busy}>{tr("Load more")}</Button>}
    </div>
  );
}
