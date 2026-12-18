// Voice/typed health diary: parse blood pressure, glucose, weight and symptoms from English,
// Hindi or Telugu text. Pure functions (no DOM, no network) shared by the browser executor,
// the API's server-side validation and the unit tests.
//
// Safety rules:
// - Values are taken only from what the person said. Nothing is guessed or filled in.
// - Out-of-range numbers are refused (likely mis-heard) and the person is asked again.
// - Warning signs trigger emergency guidance (call 108). This is NOT a diagnosis; the rules
//   listed here are a prototype list that needs clinical review before real-world use.
import { z } from "zod";
import type { Lang } from "./domain";

export const MEASUREMENT_KINDS = ["BLOOD_PRESSURE", "GLUCOSE", "WEIGHT"] as const;
export type MeasurementKind = (typeof MEASUREMENT_KINDS)[number];
export const GLUCOSE_CONTEXTS = ["FASTING", "POST_MEAL", "RANDOM"] as const;
export type GlucoseContext = (typeof GLUCOSE_CONTEXTS)[number];

export type MeasurementDraft =
  | { kind: "BLOOD_PRESSURE"; systolic: number; diastolic: number; unit: "mmHg" }
  | { kind: "GLUCOSE"; value: number; unit: "mg/dL" | "mmol/L"; context: GlucoseContext }
  | { kind: "WEIGHT"; value: number; unit: "kg" | "lb" };

export type ParseResult =
  | { ok: true; measurement: MeasurementDraft; contextAssumed?: boolean }
  | { ok: false; kind: MeasurementKind; reason: "missing-value" | "implausible" | "unit-unknown" };

/** Plausibility limits: values outside these are almost certainly mis-heard and are not saved. */
export const LIMITS = {
  systolic: [50, 260],
  diastolic: [30, 160],
  "mg/dL": [20, 600],
  "mmol/L": [1.1, 33.3],
  kg: [2, 300],
  lb: [4, 660],
} as const;

const inRange = (v: number, [lo, hi]: readonly [number, number]) => Number.isFinite(v) && v >= lo && v <= hi;

/** Server-side schema for saving a diary measurement (same limits as the parser). */
export const measurementInputSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("BLOOD_PRESSURE"),
      systolic: z.number().int().min(LIMITS.systolic[0]).max(LIMITS.systolic[1]),
      diastolic: z.number().int().min(LIMITS.diastolic[0]).max(LIMITS.diastolic[1]),
      unit: z.literal("mmHg"),
    }),
    z.object({ kind: z.literal("GLUCOSE"), value: z.number(), unit: z.enum(["mg/dL", "mmol/L"]), context: z.enum(GLUCOSE_CONTEXTS) }),
    z.object({ kind: z.literal("WEIGHT"), value: z.number(), unit: z.enum(["kg", "lb"]) }),
  ])
  .superRefine((m, ctx) => {
    if (m.kind === "BLOOD_PRESSURE" && m.systolic <= m.diastolic) ctx.addIssue({ code: "custom", message: "Systolic must be higher than diastolic" });
    if (m.kind !== "BLOOD_PRESSURE" && !inRange(m.value, LIMITS[m.unit])) ctx.addIssue({ code: "custom", message: `Value outside ${LIMITS[m.unit][0]}–${LIMITS[m.unit][1]} ${m.unit}` });
  });

// ---------------------------------------------------------------------------
const DIGITS: Record<string, string> = {};
"०१२३४५६७८९".split("").forEach((d, i) => (DIGITS[d] = String(i)));
"౦౧౨౩౪౫౬౭౮౯".split("").forEach((d, i) => (DIGITS[d] = String(i)));

/** Devanagari / Telugu digits → ASCII, lower-case, collapse spaces. */
export function normalizeDiary(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[०-९౦-౯]/g, (d) => DIGITS[d] ?? d)
    .replace(/[​‌‍]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Earliest position of any term in already-normalised text, or -1. English terms match on word
 * boundaries; Indic terms match as substrings (agglutinative suffixes). Shared by the visit parser.
 */
export function termIndex(t: string, words: readonly string[]): number {
  let best = -1;
  for (const w of words) {
    let i: number;
    if (/^[\x00-\x7f]+$/.test(w)) {
      const m = new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}([^a-z0-9]|$)`).exec(t);
      i = m ? m.index + m[1].length : -1;
    } else i = t.indexOf(w);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  }
  return best;
}
const includesAny = (t: string, words: readonly string[]) => termIndex(t, words) >= 0;

export const DIARY_WORDS = {
  bp: ["blood pressure", "bp", "b p", "बीपी", "ब्लड प्रेशर", "रक्तचाप", "బీపీ", "బిపి", "రక్తపోటు", "బ్లడ్ ప్రెషర్"],
  glucose: ["sugar", "glucose", "blood sugar", "शुगर", "शक्कर", "ग्लूकोज", "ग्लूकोज़", "షుగర్", "చక్కెర", "గ్లూకోజ్"],
  weight: ["weight", "weigh", "वजन", "वज़न", "బరువు", "వెయిట్"],
  fasting: ["fasting", "empty stomach", "before breakfast", "खाली पेट", "फास्टिंग", "ఖాళీ కడుపు", "ఫాస్టింగ్", "పరగడుపు"],
  postMeal: ["after food", "after meal", "after eating", "post meal", "after lunch", "after dinner", "after breakfast", "pp", "खाने के बाद", "भोजन के बाद", "తిన్న తర్వాత", "భోజనం తర్వాత", "తిన్నాక"],
  random: ["random", "रैंडम", "ర్యాండమ్"],
  mmol: ["mmol"],
  lb: ["pound", "pounds", "lb", "lbs", "पाउंड", "పౌండ్"],
  kg: ["kg", "kilo", "kilos", "kilogram", "kilograms", "किलो", "కిలో", "కిలోలు"],
  // "130 over 85", "130/85", "130 by 85", "130 पर 85", "130 बटा 85", "130 పై 85", "130 బై 85"
  bpSep: ["over", "by", "upon", "/", "पर", "बटा", "बाय", "ओवर", "పై", "బై", "ఓవర్", "మీద"],
};

const NUM = String.raw`(\d{1,3}(?:\.\d{1,2})?)`;

/** Recognises a diary measurement. Returns null when the text is not about BP, glucose or weight. */
export function parseMeasurement(raw: string): ParseResult | null {
  const t = normalizeDiary(raw);
  const isBp = includesAny(t, DIARY_WORDS.bp) || new RegExp(`\\b\\d{2,3}\\s*/\\s*\\d{2,3}\\b`).test(t) && !includesAny(t, [...DIARY_WORDS.glucose, ...DIARY_WORDS.weight]);
  if (isBp) {
    const sep = DIARY_WORDS.bpSep.map((s) => s.replace(/[/]/g, "\\/")).join("|");
    const m = t.match(new RegExp(`(\\d{2,3})\\s*(?:${sep})\\s*(\\d{2,3})`));
    if (!m) return { ok: false, kind: "BLOOD_PRESSURE", reason: "missing-value" };
    const systolic = Number(m[1]), diastolic = Number(m[2]);
    if (!inRange(systolic, LIMITS.systolic) || !inRange(diastolic, LIMITS.diastolic) || systolic <= diastolic) return { ok: false, kind: "BLOOD_PRESSURE", reason: "implausible" };
    return { ok: true, measurement: { kind: "BLOOD_PRESSURE", systolic, diastolic, unit: "mmHg" } };
  }
  if (includesAny(t, DIARY_WORDS.glucose)) {
    const nums = [...t.matchAll(new RegExp(NUM, "g"))].map((x) => Number(x[1]));
    if (nums.length !== 1) return { ok: false, kind: "GLUCOSE", reason: "missing-value" }; // none, or ambiguous
    const unit = includesAny(t, DIARY_WORDS.mmol) ? "mmol/L" : "mg/dL";
    if (!inRange(nums[0], LIMITS[unit])) return { ok: false, kind: "GLUCOSE", reason: "implausible" };
    const context: GlucoseContext = includesAny(t, DIARY_WORDS.fasting) ? "FASTING" : includesAny(t, DIARY_WORDS.postMeal) ? "POST_MEAL" : "RANDOM";
    const contextAssumed = context === "RANDOM" && !includesAny(t, DIARY_WORDS.random);
    return { ok: true, measurement: { kind: "GLUCOSE", value: nums[0], unit, context }, contextAssumed };
  }
  if (includesAny(t, DIARY_WORDS.weight)) {
    const nums = [...t.matchAll(new RegExp(NUM, "g"))].map((x) => Number(x[1]));
    if (nums.length !== 1) return { ok: false, kind: "WEIGHT", reason: "missing-value" };
    const unit = includesAny(t, DIARY_WORDS.lb) ? "lb" : "kg";
    if (!inRange(nums[0], LIMITS[unit])) return { ok: false, kind: "WEIGHT", reason: "implausible" };
    return { ok: true, measurement: { kind: "WEIGHT", value: nums[0], unit } };
  }
  return null;
}

/** Readings far outside usual ranges get a prompt to seek care (not a diagnosis). */
export function measurementWarning(m: MeasurementDraft): boolean {
  if (m.kind === "BLOOD_PRESSURE") return m.systolic >= 180 || m.diastolic >= 120 || m.systolic < 90;
  if (m.kind === "GLUCOSE") {
    const mgdl = m.unit === "mmol/L" ? m.value * 18 : m.value;
    return mgdl < 70 || mgdl > 300;
  }
  return false;
}

/** Trends compare only readings with the same kind, unit and (for glucose) context. */
export function comparableKey(m: { kind: string; unit: string; context?: string | null }): string {
  return `${m.kind}|${m.unit}|${m.kind === "GLUCOSE" ? m.context ?? "RANDOM" : ""}`;
}

// ---------------------------------------------------------------------------
// Symptoms
// ---------------------------------------------------------------------------
export const SYMPTOMS = {
  FEVER: { en: "fever", hi: "बुखार", te: "జ్వరం", terms: ["fever", "temperature", "बुखार", "ताप", "జ్వరం", "జ్వరము", "ఫీవర్"] },
  HEADACHE: { en: "headache", hi: "सिरदर्द", te: "తలనొప్పి", terms: ["headache", "head ache", "head pain", "सिरदर्द", "सिर दर्द", "తలనొప్పి", "తల నొప్పి"] },
  COUGH: { en: "cough", hi: "खांसी", te: "దగ్గు", terms: ["cough", "coughing", "खांसी", "खाँसी", "దగ్గు"] },
  COLD: { en: "cold / runny nose", hi: "जुकाम", te: "జలుబు", terms: ["cold", "runny nose", "sneezing", "जुकाम", "ज़ुकाम", "సర్ది", "జలుబు"] },
  BODY_PAIN: { en: "body pain", hi: "बदन दर्द", te: "ఒళ్ళు నొప్పులు", terms: ["body pain", "body ache", "बदन दर्द", "शरीर दर्द", "ఒళ్ళు నొప్పి", "ఒళ్ళు నొప్పులు", "శరీర నొప్పి"] },
  DIZZINESS: { en: "dizziness", hi: "चक्कर", te: "తల తిరగడం", terms: ["dizzy", "dizziness", "giddy", "चक्कर", "తల తిరుగు", "తల తిరగడం", "కళ్ళు తిరుగు"] },
  VOMITING: { en: "vomiting", hi: "उल्टी", te: "వాంతులు", terms: ["vomit", "vomiting", "throwing up", "उल्टी", "వాంతి", "వాంతులు"] },
  STOMACH_PAIN: { en: "stomach pain", hi: "पेट दर्द", te: "కడుపు నొప్పి", terms: ["stomach pain", "stomach ache", "abdominal pain", "पेट दर्द", "पेट में दर्द", "కడుపు నొప్పి", "కడుపునొప్పి"] },
  FATIGUE: { en: "tiredness", hi: "थकान", te: "అలసట", terms: ["tired", "tiredness", "fatigue", "weakness", "थकान", "कमज़ोरी", "कमजोरी", "అలసట", "నీరసం", "బలహీనత"] },
  // Warning signs → emergency guidance
  CHEST_PAIN: { en: "chest pain", hi: "सीने में दर्द", te: "ఛాతీ నొప్పి", terms: ["chest pain", "pain in chest", "chest tightness", "सीने में दर्द", "छाती में दर्द", "ఛాతీ నొప్పి", "ఛాతిలో నొప్పి", "గుండె నొప్పి"] },
  BREATHLESSNESS: { en: "difficulty breathing", hi: "सांस लेने में तकलीफ़", te: "ఊపిరి ఆడకపోవడం", terms: ["breathless", "short of breath", "shortness of breath", "can't breathe", "cannot breathe", "difficulty breathing", "सांस फूल", "सांस लेने में", "साँस लेने में", "ఊపిరి ఆడ", "ఆయాసం", "శ్వాస తీసుకోవడం కష్ట"] },
  FAINTING: { en: "fainting / unconsciousness", hi: "बेहोशी", te: "స్పృహ తప్పడం", terms: ["fainted", "faint", "unconscious", "passed out", "बेहोश", "बेहोशी", "స్పృహ తప్ప", "స్పృహ కోల్పో"] },
  STROKE_SIGNS: { en: "face drooping, arm weakness or slurred speech", hi: "चेहरा टेढ़ा, हाथ में कमज़ोरी या बोलने में दिक्कत", te: "ముఖం వంకర, చేయి బలహీనత లేదా మాట తడబాటు", terms: ["face drooping", "slurred speech", "one side weak", "arm weakness", "चेहरा टेढ़ा", "बोलने में दिक्कत", "ముఖం వంకర", "మాట తడబ"] },
  SEVERE_BLEEDING: { en: "heavy bleeding", hi: "बहुत खून बहना", te: "ఎక్కువ రక్తస్రావం", terms: ["heavy bleeding", "bleeding a lot", "severe bleeding", "बहुत खून", "ज्यादा खून", "ఎక్కువ రక్తం", "రక్తస్రావం"] },
  SEIZURE: { en: "seizure / fits", hi: "दौरा / मिर्गी", te: "ఫిట్స్ / మూర్ఛ", terms: ["seizure", "fits", "convulsion", "दौरा", "मिर्गी", "ఫిట్స్", "మూర్ఛ"] },
} as const;
export type SymptomCode = keyof typeof SYMPTOMS;
export const SYMPTOM_CODES = Object.keys(SYMPTOMS) as SymptomCode[];
export const RED_FLAG_CODES: readonly SymptomCode[] = ["CHEST_PAIN", "BREATHLESSNESS", "FAINTING", "STROKE_SIGNS", "SEVERE_BLEEDING", "SEIZURE"];

const SYMPTOM_CUES = ["i have", "i am having", "i'm having", "i feel", "i got", "suffering", "symptom", "since", "मुझे", "है", "हो रहा", "हो रही", "నాకు", "ఉంది", "వస్తోంది", "అవుతోంది", "లక్షణ"];

/** Symptom codes found in the text, and whether any warning sign is present. */
export function parseSymptoms(raw: string): { codes: SymptomCode[]; redFlag: boolean; cued: boolean } {
  const t = normalizeDiary(raw);
  // "chest pain" must not also count as generic pain words elsewhere; codes are independent terms.
  const codes = SYMPTOM_CODES.filter((c) => includesAny(t, SYMPTOMS[c].terms));
  return { codes, redFlag: codes.some((c) => RED_FLAG_CODES.includes(c)), cued: includesAny(t, SYMPTOM_CUES) };
}

export function symptomLabel(code: string, lang: Lang): string {
  return (SYMPTOMS as Record<string, { en: string; hi: string; te: string }>)[code]?.[lang] ?? code;
}

export const symptomInputSchema = z
  .object({
    codes: z.array(z.enum(SYMPTOM_CODES as [SymptomCode, ...SymptomCode[]])).min(1).max(8),
    description: z.string().trim().min(2).max(300),
    severity: z.enum(["MILD", "MODERATE", "SEVERE"]).optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------
const KIND_LABEL: Record<MeasurementKind, Record<Lang, string>> = {
  BLOOD_PRESSURE: { en: "Blood pressure", hi: "ब्लड प्रेशर", te: "రక్తపోటు" },
  GLUCOSE: { en: "Blood sugar", hi: "ब्लड शुगर", te: "రక్తంలో చక్కెర" },
  WEIGHT: { en: "Weight", hi: "वज़न", te: "బరువు" },
};
const CONTEXT_LABEL: Record<GlucoseContext, Record<Lang, string>> = {
  FASTING: { en: "fasting", hi: "खाली पेट", te: "ఖాళీ కడుపుతో" },
  POST_MEAL: { en: "after food", hi: "खाने के बाद", te: "భోజనం తర్వాత" },
  RANDOM: { en: "random", hi: "रैंडम", te: "ర్యాండమ్" },
};

export function measurementKindLabel(kind: string, lang: Lang): string {
  return KIND_LABEL[kind as MeasurementKind]?.[lang] ?? kind;
}

export function formatMeasurement(m: { kind: string; systolic?: number | null; diastolic?: number | null; value?: number | null; unit: string; context?: string | null }, lang: Lang): string {
  const label = measurementKindLabel(m.kind, lang);
  if (m.kind === "BLOOD_PRESSURE") return `${label} ${m.systolic}/${m.diastolic} ${m.unit}`;
  const ctx = m.kind === "GLUCOSE" && m.context ? ` (${CONTEXT_LABEL[m.context as GlucoseContext]?.[lang] ?? m.context})` : "";
  return `${label} ${m.value} ${m.unit}${ctx}`;
}
