// ASHA home visit by voice: extract BP, weight, blood sugar and notes from one English / Hindi /
// Telugu utterance. Pure functions. Each reading is parsed by the existing health-diary parser
// (src/lib/health-diary.ts) over its own segment of the sentence, so there is one set of number,
// digit-script and plausibility rules for the diary and for visits.
//
// Safety: values come only from the worker's words. Notes are taken only after an explicit
// "note(s)" cue, verbatim. Nothing is inferred, rounded or filled in.
import { ashaVisitSchema, type Lang } from "../domain";
import { DIARY_WORDS, measurementKindLabel, normalizeDiary, parseMeasurement, termIndex, type MeasurementKind } from "../health-diary";

const nfc = (xs: string[]) => xs.map((x) => x.normalize("NFC"));

export const VISIT_WORDS = {
  /** "visit" in the sense of a home visit (care-team roles only). */
  visit: nfc(["visit", "home visit", "విజిట్", "సందర్శన", "ఇంటి సందర్శన", "విజిట్‌", "विज़िट", "विजिट", "घर की विज़िट", "घर का दौरा", "दौरा"]),
  notes: nfc(["notes", "note", "remarks", "remark", "comments", "comment", "observation", "నోట్స్", "నోట్", "గమనికలు", "గమనిక", "नोट्स", "नोट", "टिप्पणी"]),
};

export interface VisitDraft {
  systolic?: number;
  diastolic?: number;
  weightKg?: number;
  bloodSugar?: number;
  notes?: string;
}

export type VisitIssue = { kind: MeasurementKind; reason: "missing-value" | "implausible" | "unit-unknown" };

export interface VisitParse extends VisitDraft {
  issues: VisitIssue[];
}

type Cue = { kind: MeasurementKind | "NOTES"; at: number };

/** Same characters as `normalizeDiary`, but keeps case so notes can be copied verbatim. */
function base(raw: string): string {
  return raw.normalize("NFC").replace(/[​‌‍]/g, "").replace(/\s+/g, " ").trim();
}

export function parseVisit(raw: string): VisitParse {
  const b = base(raw);
  const t = normalizeDiary(b); // same length as b: digit mapping and lower-casing are 1:1 here
  const cues: Cue[] = [];
  const add = (kind: Cue["kind"], words: readonly string[]) => {
    const at = termIndex(t, words);
    if (at >= 0) cues.push({ kind, at });
  };
  add("BLOOD_PRESSURE", DIARY_WORDS.bp);
  add("GLUCOSE", DIARY_WORDS.glucose);
  add("WEIGHT", DIARY_WORDS.weight);
  add("NOTES", VISIT_WORDS.notes);
  cues.sort((x, y) => x.at - y.at);

  const out: VisitParse = { issues: [] };
  // A bare "130/85" before any keyword is a blood pressure reading (same rule as the diary parser).
  const head = t.slice(0, cues[0]?.at ?? t.length);
  if (!cues.some((c) => c.kind === "BLOOD_PRESSURE") && /\d{2,3}\s*\/\s*\d{2,3}/.test(head)) cues.unshift({ kind: "BLOOD_PRESSURE", at: head.search(/\d{2,3}\s*\/\s*\d{2,3}/) });

  cues.forEach((c, i) => {
    const end = cues[i + 1]?.at ?? t.length;
    if (c.kind === "NOTES") {
      const words = b.slice(c.at, end).replace(/^\S+/, "").replace(/^[\s:;,.\-–—]+/, "").replace(/[\s,;]+$/, "").trim();
      if (words) out.notes = words.slice(0, 800);
      return;
    }
    const r = parseMeasurement(t.slice(c.at, end));
    if (!r) return;
    if (!r.ok) return void out.issues.push({ kind: r.kind, reason: r.reason });
    const m = r.measurement;
    if (m.kind === "BLOOD_PRESSURE") Object.assign(out, { systolic: m.systolic, diastolic: m.diastolic });
    else if (m.kind === "WEIGHT") {
      if (m.unit !== "kg") out.issues.push({ kind: "WEIGHT", reason: "unit-unknown" });
      else out.weightKg = m.value;
    } else if (m.unit !== "mg/dL" || !Number.isInteger(m.value)) out.issues.push({ kind: "GLUCOSE", reason: "unit-unknown" });
    else out.bloodSugar = m.value;
  });
  return out;
}

/** True when the sentence mentions a reading or a notes cue (used by the recogniser). */
export function hasVisitContent(raw: string): boolean {
  const p = parseVisit(raw);
  return p.issues.length > 0 || p.systolic !== undefined || p.weightKg !== undefined || p.bloodSugar !== undefined || p.notes !== undefined;
}

/** Later answers fill in or correct earlier ones (partial drafts during clarification). */
export function mergeVisit(prev: VisitDraft | undefined, next: VisitDraft): VisitDraft {
  const m: VisitDraft = {};
  for (const k of ["systolic", "diastolic", "weightKg", "bloodSugar", "notes"] as const) if (prev?.[k] !== undefined) (m as Record<string, unknown>)[k] = prev[k];
  for (const k of ["systolic", "diastolic", "weightKg", "bloodSugar"] as const) if (next[k] !== undefined) m[k] = next[k];
  if (next.notes) m.notes = m.notes ? `${m.notes}. ${next.notes}`.slice(0, 800) : next.notes;
  return m;
}

export const visitIsEmpty = (d: VisitDraft) => d.systolic === undefined && d.weightKg === undefined && d.bloodSugar === undefined && !d.notes;

/** The exact body for POST /api/care/patients/[id]/records, validated by the server's own schema. */
export function visitBody(d: VisitDraft) {
  const body = { kind: "HOME_VISIT" as const, ...Object.fromEntries(Object.entries(mergeVisit(undefined, d)).filter(([, v]) => v !== undefined && v !== "")) };
  const parsed = ashaVisitSchema.safeParse(body);
  return parsed.success ? { ok: true as const, body: parsed.data } : { ok: false as const, error: parsed.error.issues[0]?.message ?? "invalid" };
}

const NOTES_LABEL: Record<Lang, string> = { en: "Notes", hi: "नोट", te: "నోట్స్" };

/** One line per value for the confirmation card. */
export function visitLines(d: VisitDraft, lang: Lang): string[] {
  const lines: string[] = [];
  if (d.systolic !== undefined) lines.push(`${measurementKindLabel("BLOOD_PRESSURE", lang)}: ${d.systolic}/${d.diastolic} mmHg`);
  if (d.weightKg !== undefined) lines.push(`${measurementKindLabel("WEIGHT", lang)}: ${d.weightKg} kg`);
  if (d.bloodSugar !== undefined) lines.push(`${measurementKindLabel("GLUCOSE", lang)}: ${d.bloodSugar} mg/dL`);
  if (d.notes) lines.push(`${NOTES_LABEL[lang]}: ${d.notes}`);
  return lines;
}
