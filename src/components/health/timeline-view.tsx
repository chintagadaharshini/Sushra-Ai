"use client";
import { useI18n } from "@/lib/i18n/client";
import { msg, type MessageKey } from "@/lib/i18n/messages";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CalendarDays, ChevronRight, ClipboardCheck, FlaskConical, HeartHandshake, Loader2, NotebookPen, Pill, Stethoscope, Thermometer } from "lucide-react";
import { Input, Label } from "@/components/ui/field";
import { LANG_META, formatDate } from "@/lib/domain";
import { cn } from "@/lib/utils";

export interface TimelineItemDTO { id: string; type: string; date: string; title: string; detail: string; source: string; href?: string; flag?: "warning" }

const TYPES: { id: string; label: MessageKey; icon: typeof Activity }[] = [
  { id: "REPORT", label: msg("Reports"), icon: FlaskConical },
  { id: "CONSULTATION", label: msg("Consultations"), icon: Stethoscope },
  { id: "PRESCRIPTION", label: msg("Prescriptions"), icon: Pill },
  { id: "HOME_VISIT", label: msg("ASHA visits"), icon: HeartHandshake },
  { id: "MEASUREMENT", label: msg("Readings"), icon: Activity },
  { id: "SYMPTOM", label: msg("Symptoms"), icon: Thermometer },
  { id: "APPOINTMENT", label: msg("Appointments"), icon: CalendarDays },
  { id: "CARE_TASK", label: msg("Care tasks"), icon: ClipboardCheck },
  { id: "PATIENT_NOTE", label: msg("My notes"), icon: NotebookPen },
];
const ICON = Object.fromEntries(TYPES.map((t) => [t.id, t.icon]));

/** Unified health timeline with type and date filters. `patientId` is required for care-team viewers. */
export function TimelineView({ patientId, refreshKey = 0 }: { patientId?: string; refreshKey?: number }) {
  const { tr, uiLang, tx } = useI18n();
  const [items, setItems] = useState<TimelineItemDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [types, setTypes] = useState<string[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ lang: uiLang });
    if (patientId) qs.set("patientId", patientId);
    if (types.length) qs.set("types", types.join(","));
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    try {
      const r = await fetch(`/api/timeline?${qs}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setItems(((await r.json()) as { items: TimelineItemDTO[] }).items);
      setError(null);
    } catch {
      setError("Couldn't load the timeline. Please retry.");
    }
  }, [patientId, types, from, to, uiLang]);
  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const groups = useMemo(() => {
    const m = new Map<string, TimelineItemDTO[]>();
    for (const it of items ?? []) {
      const k = new Date(it.date).toLocaleDateString(LANG_META[uiLang].bcp47, { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
      m.set(k, [...(m.get(k) ?? []), it]);
    }
    return [...m.entries()];
  }, [items, uiLang]);

  const toggle = (id: string) => setTypes((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  return (
    <div>
      <div className="mb-4 rounded-2xl border border-line bg-white p-4 shadow-soft">
        <p className="mb-2 text-sm font-semibold text-ink-soft" id="tl-types">{tr("Show")}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="tl-types">
          {TYPES.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => toggle(id)} aria-pressed={types.includes(id)}
              className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold cursor-pointer", types.includes(id) ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-canvas text-ink hover:border-brand-300")}>
              <Icon className="size-4" aria-hidden />{tr(label)}
            </button>
          ))}
          {types.length > 0 && <button type="button" onClick={() => setTypes([])} className="min-h-11 px-2 text-sm font-semibold text-brand-700 underline cursor-pointer">{tr("Show all")}</button>}
        </div>
        <div className="mt-3 grid max-w-md grid-cols-2 gap-3">
          <div><Label htmlFor="tl-from">{tr("From")}</Label><Input id="tl-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><Label htmlFor="tl-to">{tr("To")}</Label><Input id="tl-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm">{tx(error)} <button onClick={() => void load()} className="font-semibold underline cursor-pointer">{tr("Retry")}</button></p>}
      {!items && !error && <p className="flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="size-4 animate-spin" aria-hidden />{tr("Loading timeline…")}</p>}
      {items && items.length === 0 && <p className="rounded-2xl border border-dashed border-line p-6 text-center text-muted">{tr("Nothing recorded for these filters yet.")}</p>}

      <ol className="space-y-6" data-testid="timeline">
        {groups.map(([month, list]) => (
          <li key={month}>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">{month}</h2>
            <ol className="relative space-y-2 border-l-2 border-line pl-5">
              {list.map((it) => {
                const Icon = ICON[it.type] ?? Activity;
                const body = (
                  <>
                    <span className={cn("absolute -left-[1.95rem] grid size-8 place-items-center rounded-full border-2 border-white", it.flag ? "bg-amber-100 text-warn" : "bg-brand-100 text-brand-800")}><Icon className="size-4" aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 font-semibold">{it.flag && <AlertTriangle className="size-4 text-warn" aria-label={tr("Warning sign noted")} />}{it.title}</span>
                      {it.detail && <span className="block text-sm text-ink-soft">{it.detail}</span>}
                      <span className="mt-0.5 block text-xs text-muted">{formatDate(it.date, uiLang)} · {it.source}</span>
                    </span>
                    {it.href && <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />}
                  </>
                );
                return (
                  <li key={`${it.type}-${it.id}`} className="relative" data-testid="timeline-item" data-type={it.type}>
                    {it.href ? (
                      <Link href={it.href} className="flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-brand-300">{body}</Link>
                    ) : (
                      <div className="flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3">{body}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          </li>
        ))}
      </ol>
    </div>
  );
}
