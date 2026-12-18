"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Info, Loader2 } from "lucide-react";
import { TrendChart } from "@/components/app/trend-chart";
import { Input, Label } from "@/components/ui/field";
import { formatDate } from "@/lib/domain";
import { cn } from "@/lib/utils";

interface Point { date: string; value: number; ref: { type: string; id: string; href?: string } }
interface Series {
  key: string; label: string; unit: string; source: "LAB" | "DIARY"; points: Point[]; refLow: number | null; refHigh: number | null;
  secondary?: { label: string; points: Point[] };
  latest?: { date: string; value: number; secondary?: number }; previous?: { date: string; value: number; secondary?: number };
}

const KINDS = [
  { id: "", label: "All" },
  { id: "BLOOD_PRESSURE", label: "Blood pressure" },
  { id: "GLUCOSE", label: "Blood sugar" },
  { id: "WEIGHT", label: "Weight" },
  { id: "HGB", label: "Haemoglobin" },
  { id: "CHOL", label: "Cholesterol" },
];

const fmt = (v: number, s?: number) => (s !== undefined ? `${v}/${s}` : `${v}`);

function change(s: Series): string | null {
  if (!s.latest || !s.previous) return null;
  const d = +(s.latest.value - s.previous.value).toFixed(2);
  const ds = s.latest.secondary !== undefined && s.previous.secondary !== undefined ? +(s.latest.secondary - s.previous.secondary).toFixed(2) : undefined;
  const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  return `${sign(d)}${ds !== undefined ? `/${sign(ds)}` : ""} ${s.unit}`;
}

/** Comparable trend series only (same test or reading type, same unit, same glucose context). */
export function TrendsView({ patientId }: { patientId?: string }) {
  const [series, setSeries] = useState<Series[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (patientId) qs.set("patientId", patientId);
    if (kind) qs.set("kinds", kind === "CHOL" ? "TCHOL,LDL" : kind);
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    try {
      const r = await fetch(`/api/trends?${qs}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setSeries(((await r.json()) as { series: Series[] }).series);
      setError(null);
    } catch {
      setError("Couldn't load trends. Please retry.");
    }
  }, [patientId, kind, from, to]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <p className="mb-4 flex items-start gap-2 rounded-xl border border-line bg-cream p-3 text-sm text-ink-soft">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        Trends show recorded values only. Lab results and home readings are shown separately, and readings are compared only when the unit and conditions match (for example, fasting with fasting). They are not a diagnosis or a prediction — discuss changes with your doctor.
      </p>
      <div className="mb-4 rounded-2xl border border-line bg-white p-4 shadow-soft">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Measurement type">
          {KINDS.map((k) => (
            <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}
              className={cn("min-h-11 rounded-full border px-3.5 text-sm font-semibold cursor-pointer", kind === k.id ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-canvas hover:border-brand-300")}>{k.label}</button>
          ))}
        </div>
        <div className="mt-3 grid max-w-md grid-cols-2 gap-3">
          <div><Label htmlFor="tr-from">From</Label><Input id="tr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><Label htmlFor="tr-to">To</Label><Input id="tr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm">{error}</p>}
      {!series && !error && <p className="flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="size-4 animate-spin" aria-hidden />Loading trends…</p>}
      {series && series.length === 0 && <p className="rounded-2xl border border-dashed border-line p-6 text-center text-muted">No readings for this selection yet. You can add one by voice, e.g. “my blood pressure is 130 over 85”.</p>}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {series?.map((s) => (
          <section key={s.key} className="rounded-2xl border border-line bg-white p-5 shadow-soft" data-testid="trend-series" data-key={s.key}>
            <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-lg font-bold">{s.label}</h2>
              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", s.source === "LAB" ? "bg-brand-50 text-brand-800" : "bg-amber-50 text-warn")}>{s.source === "LAB" ? "Lab results" : "Patient-reported"}</span>
            </div>
            <dl className="mb-3 grid grid-cols-3 gap-2 text-sm">
              <div><dt className="text-muted">Previous</dt><dd className="font-semibold">{s.previous ? `${fmt(s.previous.value, s.previous.secondary)} ${s.unit}` : "—"}</dd><dd className="text-xs text-muted">{s.previous ? formatDate(s.previous.date) : ""}</dd></div>
              <div><dt className="text-muted">Latest</dt><dd className="font-semibold" data-testid="trend-latest">{s.latest ? `${fmt(s.latest.value, s.latest.secondary)} ${s.unit}` : "—"}</dd><dd className="text-xs text-muted">{s.latest ? formatDate(s.latest.date) : ""}</dd></div>
              <div><dt className="text-muted">Recorded change</dt><dd className="font-semibold" data-testid="trend-change">{change(s) ?? "—"}</dd></div>
            </dl>
            <TrendChart points={s.points} secondary={s.secondary} refLow={s.refLow} refHigh={s.refHigh} unit={s.unit} label={s.secondary ? "Systolic" : s.label} />
            {s.source === "LAB" && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer font-semibold text-brand-700">Source reports ({s.points.length})</summary>
                <ul className="mt-1 space-y-1">
                  {s.points.map((p) => <li key={p.ref.id}>{p.ref.href ? <Link className="underline" href={p.ref.href}>{formatDate(p.date)} · {p.value} {s.unit}</Link> : `${formatDate(p.date)} · ${p.value} ${s.unit}`}</li>)}
                </ul>
              </details>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
