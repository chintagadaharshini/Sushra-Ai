"use client";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { ROLE_LABEL, type AccountRole } from "@/lib/domain";
import { activityLabel } from "@/lib/activity";

interface Ev { id: string; time: string; user: string; role: AccountRole; action: string; entity: string | null; channel: string; outcome: "SUCCESS" | "DENIED" | "FAILED" }

export function AuditLogTable() {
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
    if (!res.ok) { setError(res.status === 429 ? "Too many requests. Please wait a moment." : "Could not load the audit log."); setBusy(false); return; }
    const d = await res.json();
    setRows((r) => (cursor ? [...r, ...d.events] : d.events));
    setNext(d.nextCursor); setBusy(false);
  }, [outcome, role]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">Outcome
          <Select value={outcome} onChange={(e) => setOutcome(e.target.value)} className="mt-1"><option value="">All</option><option value="SUCCESS">Success</option><option value="DENIED">Denied</option><option value="FAILED">Failed</option></Select>
        </label>
        <label className="text-sm font-semibold">User type
          <Select value={role} onChange={(e) => setRole(e.target.value)} className="mt-1"><option value="">All</option><option value="PATIENT">Patient</option><option value="DOCTOR">Doctor</option><option value="ASHA">ASHA worker</option><option value="ADMIN">Administrator</option></Select>
        </label>
        <Button type="button" variant="outline" onClick={() => load()} disabled={busy}>Refresh</Button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm text-bad">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b border-line text-muted"><th className="py-2 pr-3">Time</th><th className="pr-3">User</th><th className="pr-3">Action</th><th className="pr-3">Where</th><th>Outcome</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} className="border-b border-line/60 align-top">
                <td className="py-2 pr-3 whitespace-nowrap">{new Date(e.time).toLocaleString("en-IN")}</td>
                <td className="pr-3">{e.user} <span className="text-muted">({ROLE_LABEL[e.role] ?? e.role})</span></td>
                <td className="pr-3"><span className="font-mono text-xs">{e.action}</span><br /><span className="text-muted">{activityLabel(e.action)}</span></td>
                <td className="pr-3 text-muted">{e.entity ?? "—"} · {e.channel}</td>
                <td><Badge tone={e.outcome === "SUCCESS" ? "brand" : e.outcome === "DENIED" ? "warn" : "bad"}>{e.outcome}</Badge></td>
              </tr>
            ))}
            {!rows.length && !busy && <tr><td colSpan={5} className="py-6 text-center text-muted">No events match.</td></tr>}
          </tbody>
        </table>
      </div>
      {next && <Button type="button" variant="outline" onClick={() => load(next)} disabled={busy}>Load more</Button>}
    </div>
  );
}
