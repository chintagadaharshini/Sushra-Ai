"use client";
import { useI18n } from "@/lib/i18n/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, FileUp, Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import type { DraftRow, ReportDraft } from "@/lib/report-extract";
import { cn } from "@/lib/utils";

type Row = DraftRow & { key: number };
const num = (s: string) => (s.trim() === "" ? null : Number(s));

export function ReportUploader() {
  const { tr, tx } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState<"upload" | "save" | null>(null);
  const [error, setError] = useState<{ text: string; recordId?: string | null } | null>(null);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ReportDraft | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [facility, setFacility] = useState("");
  const [checked, setChecked] = useState(false);

  async function upload(file: File) {
    setBusy("upload"); setError(null); setDraft(null); setChecked(false);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/reports", { method: "POST", body: fd });
      const d = (await r.json().catch(() => ({}))) as { error?: string; code?: string; recordId?: string | null; uploadId?: string; draft?: ReportDraft };
      if (!r.ok) return setError({ text: d.error ?? tr("Upload failed."), recordId: d.code === "DUPLICATE" ? d.recordId : undefined });
      setUploadId(d.uploadId!); setDraft(d.draft!);
      setRows(d.draft!.rows.map((x, i) => ({ ...x, key: i })));
      setTitle(d.draft!.title); setDate(d.draft!.reportDate ?? ""); setFacility(d.draft!.facility ?? "");
    } catch {
      setError({ text: tr("Upload failed. Check your connection and try again.") });
    } finally {
      setBusy(null);
    }
  }

  const update = (key: number, patch: Partial<Row>) => {
    setChecked(false); // edits require a new explicit confirmation
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch, issues: r.issues.filter((i) => !i.startsWith("Unit") || !("unit" in patch)) } : r)));
  };

  async function save() {
    if (!uploadId) return;
    setBusy("save"); setError(null);
    try {
      const body = {
        title, reportDate: date, ...(facility.trim() ? { facility } : {}),
        rows: rows.map((r) => ({ name: r.name, code: r.code, value: r.value, valueText: r.valueText, unit: r.unit, refLow: r.refLow, refHigh: r.refHigh, refText: r.refText, sourceLine: r.sourceLine })),
      };
      const res = await fetch(`/api/reports/${uploadId}/confirm`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = (await res.json().catch(() => ({}))) as { recordId?: string; error?: string; issues?: { path: (string | number)[]; message: string }[] };
      if (!res.ok) throw new Error(d.issues?.[0] ? `${typeof d.issues[0].path[1] === "number" ? tr("Row {0}{1}: ", d.issues[0].path[1] + 1, d.issues[0].path[2] ? `, ${String(d.issues[0].path[2])}` : "") : ""}${tx(d.issues[0].message)}` : d.error ?? tr("Could not save."));
      router.push(`/records/${d.recordId}`);
    } catch (e) {
      setError({ text: (e as Error).message });
      setBusy(null);
    }
  }

  async function discard() {
    if (uploadId) await fetch(`/api/reports/${uploadId}/discard`, { method: "POST" }).catch(() => {});
    setUploadId(null); setDraft(null); setRows([]);
  }

  return (
    <div className="space-y-6">
      {!draft && (
        <Card>
          <CardContent className="p-6">
            <label className={cn("flex min-h-40 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line bg-canvas p-6 text-center hover:border-brand-300", busy && "pointer-events-none opacity-70")}>
              {busy === "upload" ? <Loader2 className="size-8 animate-spin text-brand-600" aria-hidden /> : <FileUp className="size-8 text-brand-600" aria-hidden />}
              <span className="font-semibold">{busy === "upload" ? tr("Reading your report… (photos can take up to a minute)") : tr("Choose a PDF or a photo of your report")}</span>
              <span className="text-sm text-muted">{tr("Use synthetic or your own reports only. The file is stored with your records and shared only with people you share records with.")}</span>
              <input type="file" accept="application/pdf,image/png,image/jpeg" className="sr-only" aria-label={tr("Report file")} disabled={Boolean(busy)} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
            </label>
          </CardContent>
        </Card>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm">
          {tx(error.text)} {error.recordId && <Link className="font-semibold underline" href={`/records/${error.recordId}`}>{tr("Open the saved record")}</Link>}
        </p>
      )}

      {draft && (
        <Card>
          <CardHeader><CardTitle>{tr("Check the values before saving")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="flex items-start gap-2 rounded-xl bg-cream p-3 text-sm text-ink-soft"><ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />{draft.method === "OCR" ? tr("Read from the image by OCR (confidence {0}%).", draft.ocrConfidence ?? "?") : tr("Read from the PDF text.")} {tr("Empty fields may be missing from the report or may not have been recognised. Compare each row with your paper report and correct anything that is wrong.")}</p>
            {draft.issues.length > 0 && <ul className="space-y-1" data-testid="draft-issues">{draft.issues.map((i) => <li key={i} className="flex items-center gap-2 text-sm text-warn"><AlertTriangle className="size-4" aria-hidden />{tx(i)}</li>)}</ul>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div><Label htmlFor="r-title">{tr("Report name")}</Label><Input id="r-title" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div><Label htmlFor="r-date">{tr("Report date")}</Label><Input id="r-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(!date && "border-amber-400 bg-amber-50")} /></div>
              <div><Label htmlFor="r-fac">{tr("Laboratory")}</Label><Input id="r-fac" value={facility} onChange={(e) => setFacility(e.target.value)} /></div>
            </div>
            <ul className="space-y-3" data-testid="draft-rows">
              {rows.map((r, i) => (
                <li key={r.key} className={cn("rounded-2xl border p-3", r.issues.length ? "border-amber-300 bg-amber-50/40" : "border-line")} data-testid="draft-row">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                    <div className="col-span-2"><Label htmlFor={`n${r.key}`}>{tr("Test")}</Label><Input id={`n${r.key}`} value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} /></div>
                    <div><Label htmlFor={`v${r.key}`}>{tr("Value")}</Label><Input id={`v${r.key}`} inputMode="decimal" value={r.value ?? r.valueText ?? ""} onChange={(e) => update(r.key, Number.isNaN(Number(e.target.value)) || e.target.value === "" ? { value: null, valueText: e.target.value || null } : { value: Number(e.target.value), valueText: null })} /></div>
                    <div><Label htmlFor={`u${r.key}`}>{tr("Unit")}</Label><Input id={`u${r.key}`} value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })} className={cn(!r.unit && "border-amber-400")} /></div>
                    <div><Label htmlFor={`l${r.key}`}>{tr("Range low")}</Label><Input id={`l${r.key}`} inputMode="decimal" value={r.refLow ?? ""} onChange={(e) => update(r.key, { refLow: num(e.target.value), refText: null })} /></div>
                    <div><Label htmlFor={`h${r.key}`}>{tr("Range high")}</Label><Input id={`h${r.key}`} inputMode="decimal" value={r.refHigh ?? ""} onChange={(e) => update(r.key, { refHigh: num(e.target.value), refText: null })} /></div>
                  </div>
                  <p className="mt-2 text-xs text-muted">{tr("From the report: “{0}”", tx(r.sourceLine))}</p>
                  {r.issues.map((iss) => <p key={iss} className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-warn" data-testid="row-issue"><AlertTriangle className="size-3.5" aria-hidden />{tx(iss)}</p>)}
                  <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="mt-2 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-bad hover:underline cursor-pointer" aria-label={tr("Remove row {0}", i + 1)}><Trash2 className="size-4" aria-hidden />{tr("Remove")}</button>
                </li>
              ))}
            </ul>
            {rows.length === 0 && <p className="text-sm text-muted">{tr("No rows. Add a value from the report, or discard this upload.")}</p>}
            <Button variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, { key: Date.now(), name: "", code: `X_MANUAL_${rs.length + 1}`, known: false, value: null, valueText: null, unit: "", refLow: null, refHigh: null, refText: null, sourceLine: "Entered by hand", issues: ["Entered by hand — check against the report"] }])}><Plus />{tr("Add a value")}</Button>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-1" />
              {tr("I have compared these values with my report. I understand they are saved as an uploaded report, not verified by a doctor.")}
            </label>
            <div className="flex flex-wrap gap-2">
              <Button variant="brand" disabled={!checked || !rows.length || busy === "save"} onClick={() => void save()}>{busy === "save" && <Loader2 className="animate-spin" />}{tr("Save as a record")}</Button>
              <Button variant="outline" onClick={() => void discard()}>{tr("Discard")}</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
