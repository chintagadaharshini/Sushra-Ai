import { getI18n } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/messages";
import { ArrowDown, ArrowUp, Check, Minus } from "lucide-react";
import { rangeStatus, type LabResultDTO } from "@/lib/domain";
import { formatRange, labName } from "@/lib/explain";
import { cn } from "@/lib/utils";

const STATUS = {
  low: { label: msg("Below range"), icon: ArrowDown, cls: "bg-amber-50 text-warn ring-amber-200" },
  high: { label: msg("Above range"), icon: ArrowUp, cls: "bg-amber-50 text-warn ring-amber-200" },
  normal: { label: msg("Within range"), icon: Check, cls: "bg-brand-50 text-brand-800 ring-brand-200" },
  unknown: { label: msg("No range given"), icon: Minus, cls: "bg-cream text-ink-soft ring-line" },
};

/** Position of the value against the lab's own range (one-sided ranges handled). */
function RangeBar({ r }: { r: LabResultDTO }) {
  if (r.value == null || (r.refLow == null && r.refHigh == null)) return null;
  const lo = r.refLow ?? Math.min(r.value, r.refHigh!) * 0.5;
  const hi = r.refHigh ?? Math.max(r.value, r.refLow!) * 1.5;
  const span = hi - lo;
  const min = lo - span * 0.5, max = hi + span * 0.5;
  const pct = (v: number) => Math.max(2, Math.min(98, ((v - min) / (max - min)) * 100));
  const s = rangeStatus(r);
  return (
    <div className="relative mt-2 h-2 w-full max-w-56 rounded-full bg-cream" aria-hidden>
      <div className="absolute inset-y-0 rounded-full bg-brand-200" style={{ left: `${pct(lo)}%`, width: `${pct(hi) - pct(lo)}%` }} />
      <div className={cn("absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white", s === "normal" ? "bg-brand-600" : "bg-warn")} style={{ left: `${pct(r.value)}%` }} />
    </div>
  );
}

export async function LabTable({ results }: { results: LabResultDTO[] }) {
  const { tr, uiLang } = await getI18n();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead className="text-sm text-muted max-sm:sr-only">
          <tr><th className="py-2 pr-4">{tr("Test")}</th><th className="pr-4">{tr("Your value")}</th><th className="pr-4">{tr("Lab reference range")}</th><th>{tr("Status")}</th></tr>
        </thead>
        <tbody>
          {results.map((r) => {
            const st = STATUS[rangeStatus(r)];
            const Icon = st.icon;
            return (
              <tr key={r.id} className="border-t border-line align-top max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-4 max-sm:py-3">
                <td className="font-semibold max-sm:w-full sm:py-3 sm:pr-4">{labName(r.testCode, uiLang, r.testName)}<RangeBar r={r} />{r.sourceText && <span className="mt-1 block text-xs font-normal text-muted" data-testid="source-line">{tr("From report: “{0}”", r.sourceText)}</span>}</td>
                <td className="text-lg font-bold sm:py-3 sm:pr-4">{r.value ?? r.valueText} <span className="text-sm font-normal text-muted">{r.unit}</span></td>
                <td className="text-sm text-ink-soft sm:py-3 sm:pr-4"><span className="sm:hidden">{tr("Lab reference range:")} </span>{formatRange(r)}</td>
                <td className="sm:py-3"><span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ring-1", st.cls)}><Icon className="size-3.5" aria-hidden />{tr(st.label)}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
