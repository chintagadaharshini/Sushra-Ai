"use client";
import { useI18n } from "@/lib/i18n/client";
import { useEffect, useRef, useState } from "react";
import { formatDate } from "@/lib/domain";

export interface TrendPoint { date: string; value: number }

/**
 * Trend with the lab's reference band. One series → no legend (the card title names it);
 * an optional second series (e.g. diastolic blood pressure) is dashed and gets a legend.
 * Hover/focus on a point shows a tooltip. Drawn at the real width, so text stays readable on phones.
 */
export function TrendChart({ points, refLow, refHigh, unit, label, secondary }: { points: TrendPoint[]; refLow?: number | null; refHigh?: number | null; unit: string; label: string; secondary?: { label: string; points: TrendPoint[] } }) {
  const { tr, uiLang } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  const [W, setW] = useState(520);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (points.length === 0) return <p className="text-sm text-muted">{tr("No data yet.")}</p>;
  const vals = points.map((p) => p.value).concat(secondary?.points.map((p) => p.value) ?? [], [refLow ?? Infinity, refHigh ?? -Infinity].filter(Number.isFinite) as number[]);
  // Axis margin follows the values, so creatinine (0.9) and platelets (250000) are both readable.
  const lo = Math.min(...vals), hi = Math.max(...vals), margin = (hi - lo || Math.abs(hi) || 1) * 0.15;
  const min = Math.max(0, lo - margin), max = hi + margin;
  const ticks = [min, (min + max) / 2, max].map((v) => ({ v, text: v.toFixed(max - min < 2 ? 2 : max - min < 20 ? 1 : 0) }));
  const H = 180, pad = { l: Math.max(40, 12 + 7 * Math.max(...ticks.map((t) => t.text.length))), r: 44, t: 14, b: 28 };
  const range = refLow != null && refHigh != null ? `${refLow}–${refHigh}` : refLow != null ? tr("{0} or above", refLow) : refHigh != null ? tr("up to {0}", refHigh) : null;
  const labelEvery = Math.ceil(points.length / Math.max(1, Math.floor((W - pad.l - pad.r) / 80 + 1)));
  const x = (i: number) => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (points.length - 1));
  const y = (v: number) => pad.t + ((max - v) * (H - pad.t - pad.b)) / (max - min);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
  return (
    <figure ref={box} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="group" aria-label={tr("{0} trend: {1}", label, points.map((p) => `${formatDate(p.date, uiLang)} ${p.value} ${unit}`).join(", "))}>
        {range && (
          <g>
            <rect x={pad.l} y={y(refHigh ?? max)} width={W - pad.l - pad.r} height={y(refLow ?? min) - y(refHigh ?? max)} fill="#d1faeb" opacity={0.7} />
          </g>
        )}
        {ticks.map((t) => (
          <g key={t.v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t.v)} y2={y(t.v)} stroke="#e7e2d9" strokeDasharray="2 4" />
            <text x={pad.l - 8} y={y(t.v) + 4} textAnchor="end" fontSize="11" fill="#5b6b7b">{t.text}</text>
          </g>
        ))}
        <path d={path} fill="none" stroke="#0a936f" strokeWidth={2} strokeLinejoin="round" />
        {secondary && secondary.points.length > 0 && (
          <g>
            <path d={secondary.points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ")} fill="none" stroke="#7c4a03" strokeWidth={2} strokeDasharray="6 4" strokeLinejoin="round" />
            {secondary.points.map((p, i) => <circle key={`s${i}`} cx={x(i)} cy={y(p.value)} r={4} fill="#7c4a03" stroke="#fff" strokeWidth={2} />)}
          </g>
        )}
        {points.map((p, i) => (
          <g key={`${p.date}-${i}`}>
            <circle cx={x(i)} cy={y(p.value)} r={hover === i ? 7 : 5} fill="#0a936f" stroke="#fff" strokeWidth={2} />
            <circle
              cx={x(i)} cy={y(p.value)} r={18} fill="transparent" tabIndex={0} role="img"
              aria-label={`${formatDate(p.date, uiLang)}: ${p.value}${secondary?.points[i] ? `/${secondary.points[i].value}` : ""} ${unit}`}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
            />
            {(points.length - 1 - i) % labelEvery === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#5b6b7b">{formatDate(p.date, uiLang)}</text>}
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow-lg"
          style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(points[hover].value) / H) * 100}%`, transform: "translate(-50%, -130%)" }}>
          <b>{points[hover].value}{secondary?.points[hover] ? `/${secondary.points[hover].value}` : ""} {unit}</b> · {formatDate(points[hover].date, uiLang)}
        </div>
      )}
      {(secondary || range) && (
        <figcaption className="mt-1 flex flex-wrap gap-4 text-xs text-ink-soft">
          {range && <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm bg-[#d1faeb]" aria-hidden />{tr("Lab reference range:")} {range} {unit}</span>}
          {secondary && <>
          <span className="flex items-center gap-1.5"><svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke="#0a936f" strokeWidth="2" /></svg>{label}</span>
          <span className="flex items-center gap-1.5"><svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke="#7c4a03" strokeWidth="2" strokeDasharray="6 4" /></svg>{secondary.label}</span>
          </>}
        </figcaption>
      )}
    </figure>
  );
}
