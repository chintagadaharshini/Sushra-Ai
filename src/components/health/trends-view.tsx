"use client";
import { useI18n } from "@/lib/i18n/client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Info, Loader2 } from "lucide-react";
import { TrendChart } from "@/components/app/trend-chart";
import { Input, Label } from "@/components/ui/field";
import { formatDate } from "@/lib/domain";
import { inTrendGroup, TREND_GROUPS } from "@/lib/trend-groups";
import { cn } from "@/lib/utils";

interface Point { date: string; value: number; ref: { type: string; id: string; href?: string } }
interface Series {
  key: string; label: string; unit: string; source: "LAB" | "DIARY"; points: Point[]; refLow: number | null; refHigh: number | null;
  secondary?: { label: string; points: Point[] };
  latest?: { date: string; value: number; secondary?: number }; previous?: { date: string; value: number; secondary?: number };
}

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
  const { tr, uiLang, tx } = useI18n();
  const [series, setSeries] = useState<Series[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [group, setGroup] = useState(TREND_GROUPS[0]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // One request per patient and date range; switching the filter only re-filters what is already loaded.
  useEffect(() => {
    const ctl = new AbortController();
    const qs = new URLSearchParams({ lang: uiLang });
    if (patientId) qs.set("patientId", patientId);
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const r = await fetch(`/api/trends?${qs}`, { cache: "no-store", signal: ctl.signal });
        if (!r.ok) throw new Error();
        const body = (await r.json()) as { series: Series[] };
        if (!ctl.signal.aborted) setSeries(body.series);
      } catch {
        if (ctl.signal.aborted) return; // a newer request replaced this one
        setSeries(null); // never leave charts from another date range on screen
        setError("Couldn't load trends.");
      }
      if (!ctl.signal.aborted) setLoading(false);
    })();
    return () => ctl.abort();
  }, [patientId, from, to, attempt, uiLang]);

  const shown = series?.filter((s) => inTrendGroup(s.key, group));

  return (
    <div>
      <p className="mb-4 flex items-start gap-2 rounded-xl border border-line bg-cream p-3 text-sm text-ink-soft">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        {tr("Trends show recorded values only. Lab results and home readings are shown separately, and readings are compared only when the unit and conditions match (for example, fasting with fasting). They are not a diagnosis or a prediction — discuss changes with your doctor.")}
      </p>
      <div className="mb-4 rounded-2xl border border-line bg-white p-4 shadow-soft">
        <div className="flex flex-wrap gap-2" role="group" aria-label={tr("Measurement type")}>
          {TREND_GROUPS.map((g) => (
            <button key={g.id} type="button" aria-pressed={group.id === g.id} onClick={() => setGroup(g)}
              className={cn("min-h-11 rounded-full border px-3.5 text-sm font-semibold cursor-pointer", group.id === g.id ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-canvas hover:border-brand-300")}>{tx(g.label)}</button>
          ))}
        </div>
        <div className="mt-3 grid max-w-md grid-cols-2 gap-3">
          <div><Label htmlFor="tr-from">{tr("From")}</Label><Input id="tr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><Label htmlFor="tr-to">{tr("To")}</Label><Input id="tr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
      </div>

      {error && <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm">{tx(error)}<button type="button" onClick={() => setAttempt((n) => n + 1)} className="min-h-11 rounded-xl border border-line bg-white px-4 font-semibold hover:border-brand-300 cursor-pointer">{tr("Try again")}</button></p>}
      <p className="mb-3 flex min-h-5 items-center gap-2 text-sm text-muted" role="status">
        {loading ? <><Loader2 className="size-4 animate-spin" aria-hidden />{tr("Loading trends…")}</> : shown?.length ? shown.length === 1 ? tr("1 chart") : tr("{0} charts", shown.length) : ""}
      </p>
      {!loading && shown?.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line p-6 text-center text-muted" data-testid="trends-empty">
          {group.kinds ? tr("No results for “{0}”", tx(group.label)) : tr("No results")}{from || to ? tr(" in these dates") : tr(" yet")}.{!patientId && tr(" You can add a home reading by voice, e.g. “my blood pressure is 130 over 85”.")}
        </p>
      )}

      <div aria-busy={loading} className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {shown?.map((s) => (
          <section key={s.key} className="rounded-2xl border border-line bg-white p-5 shadow-soft" data-testid="trend-series" data-key={s.key}>
            <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-lg font-bold">{s.label}</h2>
              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", s.source === "LAB" ? "bg-brand-50 text-brand-800" : "bg-amber-50 text-warn")}>{s.source === "LAB" ? tr("Lab results") : tr("Patient-reported")}</span>
            </div>
            <dl className="mb-3 grid grid-cols-3 gap-2 text-sm">
              <div><dt className="text-muted">{tr("Previous")}</dt><dd className="font-semibold">{s.previous ? `${fmt(s.previous.value, s.previous.secondary)} ${s.unit}` : "—"}</dd><dd className="text-xs text-muted">{s.previous ? formatDate(s.previous.date, uiLang) : ""}</dd></div>
              <div><dt className="text-muted">{tr("Latest")}</dt><dd className="font-semibold" data-testid="trend-latest">{s.latest ? `${fmt(s.latest.value, s.latest.secondary)} ${s.unit}` : "—"}</dd><dd className="text-xs text-muted">{s.latest ? formatDate(s.latest.date, uiLang) : ""}</dd></div>
              <div><dt className="text-muted">{tr("Recorded change")}</dt><dd className="font-semibold" data-testid="trend-change">{change(s) ?? "—"}</dd></div>
            </dl>
            <TrendChart points={s.points} secondary={s.secondary} refLow={s.refLow} refHigh={s.refHigh} unit={s.unit} label={s.secondary ? tr("Systolic") : s.label} />
            {s.source === "LAB" && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer font-semibold text-brand-700">{tr("Source reports")} ({s.points.length})</summary>
                <ul className="mt-1 space-y-1">
                  {s.points.map((p) => <li key={p.ref.id}>{p.ref.href ? <Link className="underline" href={p.ref.href}>{formatDate(p.date, uiLang)} · {p.value} {s.unit}</Link> : `${formatDate(p.date, uiLang)} · ${p.value} ${s.unit}`}</li>)}
                </ul>
              </details>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
