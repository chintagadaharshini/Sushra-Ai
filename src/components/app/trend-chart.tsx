"use client";
import { useState } from "react";
import { formatDate } from "@/lib/domain";

export interface TrendPoint { date: string; value: number }

/**
 * Trend with the lab's reference band. One series → no legend (the card title names it);
 * an optional second series (e.g. diastolic blood pressure) is dashed and gets a legend.
 * Hover/focus on a point shows a tooltip.
 */
export function TrendChart({ points, refLow, refHigh, unit, label, secondary }: { points: TrendPoint[]; refLow?: number | null; refHigh?: number | null; unit: string; label: string; secondary?: { label: string; points: TrendPoint[] } }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0) return <p className="text-sm text-muted">No data yet.</p>;
  const W = 520, H = 180, pad = { l: 40, r: 44, t: 14, b: 28 };
  const vals = points.map((p) => p.value).concat(secondary?.points.map((p) => p.value) ?? [], [refLow ?? Infinity, refHigh ?? -Infinity].filter(Number.isFinite) as number[]);
  const min = Math.floor(Math.min(...vals) - 1), max = Math.ceil(Math.max(...vals) + 1);
  const x = (i: number) => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (points.length - 1));
  const y = (v: number) => pad.t + ((max - v) * (H - pad.t - pad.b)) / (max - min);
  const ticks = [min, (min + max) / 2, max];
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label} trend: ${points.map((p) => `${formatDate(p.date)} ${p.value} ${unit}`).join(", ")}`}>
        {refLow != null && refHigh != null && (
          <g>
            <rect x={pad.l} y={y(refHigh)} width={W - pad.l - pad.r} height={y(refLow) - y(refHigh)} fill="#d1faeb" opacity={0.7} />
            <text x={W - pad.r - 4} y={y(refHigh) + 13} textAnchor="end" fontSize="11" fill="#0a755b" fontWeight={600}>Lab reference range</text>
          </g>
        )}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e7e2d9" strokeDasharray="2 4" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#5b6b7b">{Number(t.toFixed(1))}</text>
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
              cx={x(i)} cy={y(p.value)} r={18} fill="transparent" tabIndex={0}
              aria-label={`${formatDate(p.date)}: ${p.value}${secondary?.points[i] ? `/${secondary.points[i].value}` : ""} ${unit}`}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
            />
            <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#5b6b7b">{formatDate(p.date)}</text>
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow-lg"
          style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(points[hover].value) / H) * 100}%`, transform: "translate(-50%, -130%)" }}>
          <b>{points[hover].value}{secondary?.points[hover] ? `/${secondary.points[hover].value}` : ""} {unit}</b> · {formatDate(points[hover].date)}
        </div>
      )}
      {secondary && (
        <figcaption className="mt-1 flex flex-wrap gap-4 text-xs text-ink-soft">
          <span className="flex items-center gap-1.5"><svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke="#0a936f" strokeWidth="2" /></svg>{label}</span>
          <span className="flex items-center gap-1.5"><svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke="#7c4a03" strokeWidth="2" strokeDasharray="6 4" /></svg>{secondary.label}</span>
        </figcaption>
      )}
    </figure>
  );
}
