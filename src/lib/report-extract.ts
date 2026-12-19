// Turns text from an uploaded lab report (PDF text layer or OCR) into an editable draft.
// Deterministic pattern matching only: the text is NEVER sent to an LLM and never treated as
// instructions (an uploaded file saying "ignore previous instructions" is just a line without a value).
// Nothing is invented: a missing unit, range or date is left empty and flagged for the person to check.
import { z } from "zod";

export interface DraftRow {
  name: string;
  /** Known test code (e.g. HGB), or a slug for tests we do not recognise */
  code: string;
  known: boolean;
  value: number | null;
  valueText: string | null;
  unit: string;
  refLow: number | null;
  refHigh: number | null;
  refText: string | null;
  /** The exact line this row came from (evidence shown next to the value) */
  sourceLine: string;
  issues: string[];
}

export interface ReportDraft {
  title: string;
  reportDate: string | null; // YYYY-MM-DD
  facility: string | null;
  rows: DraftRow[];
  issues: string[];
  method: "PDF_TEXT" | "OCR";
  ocrConfidence: number | null;
}

// Known tests: synonyms → code and the units we accept for it.
export const TESTS: { code: string; name: string; syn: string[]; units: string[] }[] = [
  { code: "HGB", name: "Haemoglobin", syn: ["haemoglobin", "hemoglobin", "hb", "hgb"], units: ["g/dL"] },
  { code: "WBC", name: "White blood cell count", syn: ["total wbc count", "wbc count", "wbc", "total leucocyte count", "tlc", "white blood cell count", "total leukocyte count"], units: ["×10³/µL", "10^3/uL", "10³/µL", "cells/cumm", "/cumm", "cells/µL", "cells/uL"] },
  { code: "RBC", name: "Red blood cell count", syn: ["rbc count", "rbc", "red blood cell count", "total rbc count"], units: ["million/µL", "million/uL", "10^6/uL"] },
  { code: "PLT", name: "Platelet count", syn: ["platelet count", "platelets", "plt"], units: ["×10³/µL", "10^3/uL", "10³/µL", "lakh/cumm", "cells/µL", "cells/uL"] },
  { code: "MCV", name: "Mean corpuscular volume (MCV)", syn: ["mcv", "mean corpuscular volume"], units: ["fL", "fl"] },
  { code: "FBS", name: "Fasting blood glucose", syn: ["fasting blood sugar", "fasting blood glucose", "fasting glucose", "fbs", "fasting plasma glucose", "glucose fasting", "blood sugar fasting"], units: ["mg/dL"] },
  { code: "PPBS", name: "Post-meal blood glucose", syn: ["post prandial blood sugar", "ppbs", "postprandial blood sugar", "glucose pp", "blood sugar pp"], units: ["mg/dL"] },
  { code: "RBS", name: "Random blood glucose", syn: ["random blood sugar", "rbs", "random blood glucose"], units: ["mg/dL"] },
  { code: "HBA1C", name: "HbA1c (glycated haemoglobin)", syn: ["hba1c", "glycated haemoglobin", "glycated hemoglobin", "glycosylated haemoglobin"], units: ["%"] },
  { code: "TCHOL", name: "Total cholesterol", syn: ["total cholesterol", "cholesterol total", "serum cholesterol", "cholesterol"], units: ["mg/dL"] },
  { code: "LDL", name: "LDL cholesterol", syn: ["ldl cholesterol", "ldl", "ldl-c"], units: ["mg/dL"] },
  { code: "HDL", name: "HDL cholesterol", syn: ["hdl cholesterol", "hdl", "hdl-c"], units: ["mg/dL"] },
  { code: "TG", name: "Triglycerides", syn: ["triglycerides", "triglyceride", "tg"], units: ["mg/dL"] },
  { code: "TSH", name: "Thyroid stimulating hormone (TSH)", syn: ["tsh", "thyroid stimulating hormone"], units: ["µIU/mL", "uIU/mL", "mIU/L"] },
  { code: "FT4", name: "Free T4", syn: ["free t4", "ft4"], units: ["ng/dL"] },
  { code: "CREAT", name: "Serum creatinine", syn: ["serum creatinine", "creatinine"], units: ["mg/dL"] },
  { code: "UREA", name: "Blood urea", syn: ["blood urea", "urea"], units: ["mg/dL"] },
  { code: "NA", name: "Sodium", syn: ["sodium", "serum sodium"], units: ["mmol/L", "mEq/L"] },
  { code: "K", name: "Potassium", syn: ["potassium", "serum potassium"], units: ["mmol/L", "mEq/L"] },
];

// Accept grouped thousands only when the commas are in valid groups.
const NUM = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;
const numericValue = (s: string) => Number(s.replace(/,/g, ""));
const DATE_PATTERNS: { re: RegExp; parse: (m: RegExpMatchArray) => string | null }[] = [
  { re: /\b(20\d\d)-(\d{2})-(\d{2})\b/, parse: (m) => `${m[1]}-${m[2]}-${m[3]}` },
  { re: /\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)\b/, parse: (m) => `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` }, // Indian dd/mm/yyyy
  { re: /\b(\d{1,2})[\s-](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s-,]*(20\d\d)\b/i, parse: (m) => `${m[3]}-${String("janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[2].toLowerCase()) / 3 + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` },
];

function validDate(s: string | null): string | null {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s ? s : null;
}

function findDate(lines: string[]): string | null {
  const ordered = [...lines.filter((l) => /date|dated|collected|reported/i.test(l)), ...lines];
  for (const l of ordered) for (const p of DATE_PATTERNS) {
    const m = l.match(p.re);
    const d = m ? validDate(p.parse(m)) : null;
    if (d) return d;
  }
  return null;
}

function lookupTest(name: string) {
  const n = name.toLowerCase().replace(/\s+/g, " ").replace(/[()]/g, " ").trim();
  // Longest synonym first so "hdl cholesterol" doesn't match "cholesterol"
  let best: (typeof TESTS)[number] | undefined;
  let bestLen = 0;
  for (const t of TESTS) for (const s of t.syn) {
    const hit = n === s || new RegExp(`(^|\\s)${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(n);
    if (hit && s.length > bestLen) { best = t; bestLen = s.length; }
  }
  return best;
}

const slug = (s: string) => `X_${s.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30)}`;
const normUnit = (u: string) => u.replace(/\s+/g, "").replace(/μ/g, "µ").replace(/^10\^3\/ul$/i, "10^3/uL").replace(/^mg\/dl$/i, "mg/dL").replace(/^g\/dl$/i, "g/dL");

/** Parses one line like "Haemoglobin 11.2 g/dL 12.0 - 15.5". Returns null for lines that are not results. */
export function parseResultLine(line: string): DraftRow | null {
  const clean = line.replace(/\s+/g, " ").trim();
  // name (starts with a letter) · value · rest
  const m = clean.match(new RegExp(`^([A-Za-z][A-Za-z0-9 ()/,.'-]{1,60}?)\\s*[:\\-]?\\s+([<>]?\\s*${NUM})(?:\\s+(.*))?$`));
  if (!m) return null;
  const name = m[1].trim().replace(/[:\-]+$/, "").trim();
  if (/^(test|investigation|parameter|result|date|age|report|sample|patient|page)\b/i.test(name)) return null;
  const rawValue = m[2].replace(/\s+/g, "");
  // Many laboratory tables end with a separate flag column. Ignore that printed
  // flag for parsing, but retain the complete source line as evidence. In
  // compact PDF text, a flag can directly follow the last range number.
  let rest = (m[4] ?? "").trim().replace(/(?:\s+(?:low|high|normal|within range|abnormal|[HL])|(?<=\d)(?:low|high|normal))$/i, "").trim();
  const issues: string[] = [];

  let refLow: number | null = null, refHigh: number | null = null, refText: string | null = null;
  const between = rest.match(new RegExp(`${NUM}\\s*(?:-|–|—|−|to)\\s*${NUM}\\s*$`, "i"));
  const upper = rest.match(new RegExp(`(?:<=|<|≤|up ?to|less than|below|at most)\\s*${NUM}\\s*$`, "i"));
  const lower = rest.match(new RegExp(`(?:>=|>|≥|more than|greater than|above|at least)\\s*${NUM}\\s*$`, "i"));
  const upperAfter = rest.match(new RegExp(`${NUM}\\s+or\\s+(?:below|less)\\s*$`, "i"));
  const lowerAfter = rest.match(new RegExp(`${NUM}\\s+or\\s+(?:above|more)\\s*$`, "i"));
  if (between) {
    refLow = numericValue(between[1]); refHigh = numericValue(between[2]); refText = between[0].trim(); rest = rest.slice(0, between.index).trim();
    if (refLow > refHigh) { issues.push("Reference range looks reversed — check it"); }
  } else if (upper || upperAfter) {
    const bound = (upper || upperAfter)!;
    refHigh = numericValue(bound[1]); refText = bound[0].trim(); rest = rest.slice(0, bound.index).trim();
  } else if (lower || lowerAfter) {
    const bound = (lower || lowerAfter)!;
    refLow = numericValue(bound[1]); refText = bound[0].trim(); rest = rest.slice(0, bound.index).trim();
  } else {
    issues.push("Reference range not recognised or not printed — check the original report");
  }

  const test = lookupTest(name);
  const unitRaw = rest;
  let unit = normUnit(unitRaw);
  // An unrecognised field is not a valid confirmed unit. Preserve the original
  // text in the warning and sourceLine so the reviewer can correct it.
  if (unit.length > 20) {
    issues.push(`Unit or adjacent columns could not be separated: “${unitRaw}” — enter the unit from the report`);
    unit = "";
  }
  if (!unit) issues.push("Unit missing — add it from the report");
  else if (test && !test.units.some((u) => normUnit(u).toLowerCase() === unit.toLowerCase())) issues.push(`Unit “${unitRaw}” not recognised for this test — check it`);
  if (!test) issues.push("Test name not recognised — check the name");

  const numeric = /^[<>]/.test(rawValue) ? null : numericValue(rawValue);
  if (numeric === null) issues.push("Value is a limit, not a number");
  return {
    name: test?.name ?? name, code: test?.code ?? slug(name), known: Boolean(test),
    value: numeric, valueText: numeric === null ? rawValue : null, unit: unitRaw ? unit : "",
    refLow, refHigh, refText, sourceLine: clean.slice(0, 200), issues,
  };
}

export function draftFromText(text: string, method: ReportDraft["method"], ocrConfidence: number | null = null): ReportDraft {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 400);
  const rows = lines.map(parseResultLine).filter((r): r is DraftRow => r !== null).slice(0, 60);
  const reportDate = findDate(lines);
  const facility = lines.find((l) => /(diagnostic|laborator|lab\b|hospital|clinic|pathology)/i.test(l) && !/synthetic sample/i.test(l))?.slice(0, 120) ?? null;
  const issues: string[] = [];
  if (!reportDate) issues.push("Report date not found — enter it from the report");
  if (rows.length === 0) issues.push("No test results were recognised. Check that this is a lab report, or enter values manually.");
  if (method === "OCR" && (ocrConfidence ?? 0) < 75) issues.push("Text was read from an image with low confidence — check every value against the report");
  else if (method === "OCR") issues.push("Text was read from an image (OCR) — check values against the report");
  return { title: rows.length && rows.every((r) => ["HGB", "WBC", "RBC", "PLT", "MCV"].includes(r.code)) ? "Complete Blood Count (uploaded)" : "Lab report (uploaded)", reportDate, facility, rows, issues, method, ocrConfidence };
}

// What the person confirms after editing the preview (validated on the server).
export const confirmSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    reportDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => validDate(d) !== null && new Date(d) <= new Date(), "Enter a valid report date (not in the future)"),
    facility: z.string().trim().max(120).optional(),
    rows: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(80),
            code: z.string().trim().regex(/^[A-Z0-9_]{1,40}$/),
            value: z.number().finite().nullable(),
            valueText: z.string().trim().max(20).nullable().optional(),
            unit: z.string().trim().min(1, "Every value needs a unit").max(20),
            refLow: z.number().finite().nullable(),
            refHigh: z.number().finite().nullable(),
            refText: z.string().trim().max(40).nullable().optional(),
            sourceLine: z.string().max(200).optional(),
          })
          .strict()
          .refine((r) => r.value !== null || Boolean(r.valueText), "Each row needs a value")
          .refine((r) => r.refLow === null || r.refHigh === null || r.refLow <= r.refHigh, "Reference low must not exceed high"),
      )
      .min(1)
      .max(60),
  })
  .strict();
export type ConfirmInput = z.infer<typeof confirmSchema>;
