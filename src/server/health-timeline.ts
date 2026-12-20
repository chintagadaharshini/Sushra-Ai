import "server-only";
// Unified patient timeline and comparable trend series. Callers must have checked access first
// (patient = own profile; doctor/ASHA = active CARE_ACCESS consent via canViewPatient).
import { prisma } from "./db";
import { comparableKey, formatMeasurement, symptomLabel, type MeasurementDraft } from "@/lib/health-diary";
import { TESTS } from "@/lib/report-extract";
import { labName } from "@/lib/explain";
import type { Lang } from "@/lib/domain";
import { makeI18n } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/messages";
import type { DiaryEntry } from "@/lib/voice/store";

export const TIMELINE_TYPES = ["REPORT", "CONSULTATION", "PRESCRIPTION", "HOME_VISIT", "PATIENT_NOTE", "MEASUREMENT", "SYMPTOM", "APPOINTMENT", "CARE_TASK"] as const;
export type TimelineType = (typeof TIMELINE_TYPES)[number];

export interface TimelineItem {
  id: string;
  type: TimelineType;
  date: string;
  title: string;
  detail: string;
  /** Who/what the information came from, e.g. "Laboratory report", "Patient-reported" */
  source: string;
  href?: string;
  flag?: "warning";
}

const RECORD_TYPE: Record<string, TimelineType> = { LAB_REPORT: "REPORT", IMAGING: "REPORT", CONSULTATION: "CONSULTATION", PRESCRIPTION: "PRESCRIPTION", HOME_VISIT: "HOME_VISIT", PATIENT_NOTE: "PATIENT_NOTE" };
const SOURCE_LABEL: Record<string, string> = {
  PROVIDER: "Laboratory / provider report",
  CLINICIAN_ENTERED: "Entered by doctor",
  ASHA_ENTERED: "Recorded by ASHA worker",
  PATIENT: "Patient-reported",
  PATIENT_ENTERED: "Patient-reported",
  PATIENT_REPORTED: "Patient-reported",
  ASHA_RECORDED: "Recorded by ASHA worker",
  CLINICIAN_RECORDED: "Recorded by clinician",
  UPLOADED_REPORT: "Uploaded report (patient-confirmed extraction)",
};

export interface TimelineFilter {
  types?: TimelineType[];
  from?: Date;
  to?: Date;
  limit?: number;
}

export async function buildTimeline(patientId: string, f: TimelineFilter = {}, recordHref = (id: string) => `/records/${id}`, lang: Lang = "en"): Promise<TimelineItem[]> {
  const { tr, tx } = makeI18n(lang);
  const want = (t: TimelineType) => !f.types?.length || f.types.includes(t);
  const range = (field: string) => (f.from || f.to ? { [field]: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {});
  const limit = Math.min(f.limit ?? 200, 500);
  const recordTypes = Object.entries(RECORD_TYPE).filter(([, t]) => want(t)).map(([rt]) => rt);

  const [records, measurements, symptoms, appointments, tasks] = await Promise.all([
    recordTypes.length ? prisma.healthRecord.findMany({ where: { patientId, recordType: { in: recordTypes }, ...range("recordDate") }, orderBy: { recordDate: "desc" }, take: limit, select: { id: true, recordType: true, title: true, recordDate: true, facilityName: true, source: true, summary: true, _count: { select: { labResults: true } } } }) : [],
    want("MEASUREMENT") ? prisma.healthMeasurement.findMany({ where: { patientId, ...range("measuredAt") }, orderBy: { measuredAt: "desc" }, take: limit }) : [],
    want("SYMPTOM") ? prisma.symptomEntry.findMany({ where: { patientId, ...range("notedAt") }, orderBy: { notedAt: "desc" }, take: limit }) : [],
    want("APPOINTMENT") ? prisma.appointment.findMany({ where: { patientId, ...range("createdAt") }, orderBy: { createdAt: "desc" }, take: limit, include: { facility: { select: { name: true } } } }) : [],
    want("CARE_TASK") ? listTasksForTimeline(patientId, f, limit, lang) : [],
  ]);

  const items: TimelineItem[] = [
    ...records.map((r) => ({
      id: r.id, type: RECORD_TYPE[r.recordType] ?? "REPORT", date: r.recordDate.toISOString(), title: tx(r.title),
      detail: [tx(r.facilityName), r._count.labResults ? tr("{0} lab values", r._count.labResults) : null].filter(Boolean).join(" · "),
      source: tx(SOURCE_LABEL[r.source] ?? r.source), href: recordHref(r.id),
    })),
    ...measurements.map((m) => ({
      id: m.id, type: "MEASUREMENT" as const, date: m.measuredAt.toISOString(), title: formatMeasurement(m, lang),
      detail: m.channel === "VOICE" ? tr("Entered by voice, confirmed on screen") : tr("Entered on screen"), source: tx(SOURCE_LABEL[m.source] ?? m.source),
    })),
    ...symptoms.map((s) => ({
      id: s.id, type: "SYMPTOM" as const, date: s.notedAt.toISOString(), title: tr("Symptoms: {0}", s.codes.split(",").map((c) => symptomLabel(c, lang)).join(", ")),
      detail: `“${s.description}”`, source: tx(SOURCE_LABEL[s.source] ?? s.source), ...(s.redFlag ? { flag: "warning" as const } : {}),
    })),
    ...appointments.map((a) => ({
      id: a.id, type: "APPOINTMENT" as const, date: (a.scheduledAt ?? a.createdAt).toISOString(),
      title: tr("{0} appointment {1}", tx(a.department), tx(a.status === "REQUESTED" ? "requested" : a.status.toLowerCase())),
      detail: `${a.facility.name}${a.preferredDate && !a.scheduledAt ? tr(" · preferred {0}", a.preferredDate.toISOString().slice(0, 10)) : ""}`, source: tr("Appointment request"), href: "/appointments",
    })),
    ...tasks,
  ];
  return items.sort((a, b) => +new Date(b.date) - +new Date(a.date)).slice(0, limit);
}

// Filled in by the care-task module; kept here so the timeline has one entry point.
async function listTasksForTimeline(patientId: string, f: TimelineFilter, limit: number, lang: Lang): Promise<TimelineItem[]> {
  const { tasksForTimeline } = await import("./care-tasks");
  return tasksForTimeline(patientId, f, limit, lang);
}

// ---------------------------------------------------------------------------
// Trends: one series per comparable quantity. Lab and home readings are never merged.
// ---------------------------------------------------------------------------
export interface TrendSeriesPoint { date: string; value: number; ref: { type: "LabResult" | "HealthMeasurement"; id: string; href?: string } }
export interface TrendSeries {
  key: string;
  label: string;
  unit: string;
  source: "LAB" | "DIARY";
  points: TrendSeriesPoint[];
  /** Same range on every point → can be drawn as a band; otherwise null. */
  refLow: number | null;
  refHigh: number | null;
  /** Second line for blood pressure (diastolic). */
  secondary?: { label: string; points: TrendSeriesPoint[] };
  latest?: { date: string; value: number; secondary?: number };
  previous?: { date: string; value: number; secondary?: number };
}

// Every laboratory test the report parser recognises, named as in the parser (without the bracketed part).
const LAB_SERIES = TESTS.map((t) => ({ code: t.code, name: t.name.replace(/ \(.*\)$/, "") }));

/**
 * Same unit written differently → same key: "×10³/µL" = "10^3/uL", "mg/dl" = "mg/dL". Units are never converted.
 * Only the litre's case is ignored (mU/L and MU/L differ a billion-fold), and a superscript stays a power (10³ is not 103).
 */
export const unitKey = (unit: string) =>
  unit.replace(/[⁰¹²³⁴-⁹]+/g, (p) => `^${p}`).normalize("NFKC").replace(/\s/g, "").replace(/^[×xX](?=10)/, "").replace(/μ/g, "u").replace(/L/g, "l");

const CONTEXT_TEXT: Record<string, MessageKey> = { FASTING: "fasting", POST_MEAL: "after food", RANDOM: "random" };

function withLatest(s: Omit<TrendSeries, "latest" | "previous">): TrendSeries {
  const n = s.points.length;
  const at = (i: number) => (i >= 0 ? { date: s.points[i].date, value: s.points[i].value, ...(s.secondary ? { secondary: s.secondary.points[i]?.value } : {}) } : undefined);
  return { ...s, latest: at(n - 1), previous: at(n - 2) };
}

/** `kinds` are exact laboratory codes ("K") or home reading kinds ("GLUCOSE"); empty means everything. */
export async function buildTrends(patientId: string, f: { from?: Date; to?: Date; kinds?: string[] } = {}, recordHref = (id: string) => `/records/${id}`, lang: Lang = "en"): Promise<TrendSeries[]> {
  const { tr } = makeI18n(lang);
  const dateRange = (field: string) => (f.from || f.to ? { [field]: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {});
  const kinds = f.kinds?.length ? f.kinds : null;
  const labSeries = LAB_SERIES.filter((l) => !kinds || kinds.includes(l.code));
  const [labs, measurements] = await Promise.all([
    prisma.labResult.findMany({
      where: { testCode: { in: labSeries.map((l) => l.code) }, OR: [{ value: { not: null } }, { encryptedValue: { not: null } }], record: { patientId, ...dateRange("recordDate") } },
      select: { id: true, testCode: true, value: true, unit: true, refLow: true, refHigh: true, record: { select: { id: true, recordDate: true } } },
      orderBy: [{ record: { recordDate: "asc" } }, { id: "asc" }],
    }),
    prisma.healthMeasurement.findMany({ where: { patientId, ...(kinds ? { kind: { in: kinds } } : {}), ...dateRange("measuredAt") }, orderBy: { measuredAt: "asc" } }),
  ]);

  const series: TrendSeries[] = [];
  // Group by test, then unit: values in different units are separate series, never converted silently.
  const byCode = new Map<string, Map<string, typeof labs>>();
  for (const l of labs) {
    const byUnit = byCode.get(l.testCode) ?? new Map<string, typeof labs>();
    byCode.set(l.testCode, byUnit);
    const rows = byUnit.get(unitKey(l.unit));
    if (rows) rows.push(l);
    else byUnit.set(unitKey(l.unit), [l]);
  }
  for (const def of labSeries) {
    for (const rows of byCode.get(def.code)?.values() ?? []) {
      const unit = rows[0].unit;
      const sameRange = rows.every((r) => r.refLow === rows[0].refLow && r.refHigh === rows[0].refHigh);
      series.push(withLatest({
        key: `LAB|${def.code}|${unit}`, label: tr("{0} (lab)", labName(def.code, lang, def.name)), unit, source: "LAB",
        points: rows.map((r) => ({ date: r.record.recordDate.toISOString(), value: r.value!, ref: { type: "LabResult", id: r.id, href: recordHref(r.record.id) } })),
        refLow: sameRange ? rows[0].refLow : null, refHigh: sameRange ? rows[0].refHigh : null,
      }));
    }
  }

  const groups = new Map<string, typeof measurements>();
  for (const m of measurements) groups.set(comparableKey(m), [...(groups.get(comparableKey(m)) ?? []), m]);
  for (const [key, rows] of groups) {
    const m0 = rows[0];
    const ref = (m: (typeof rows)[number]) => ({ type: "HealthMeasurement" as const, id: m.id });
    if (m0.kind === "BLOOD_PRESSURE") {
      series.push(withLatest({
        key: `DIARY|${key}`, label: tr("Blood pressure (home readings)"), unit: "mmHg", source: "DIARY", refLow: null, refHigh: null,
        points: rows.map((m) => ({ date: m.measuredAt.toISOString(), value: m.systolic!, ref: ref(m) })),
        secondary: { label: tr("Diastolic"), points: rows.map((m) => ({ date: m.measuredAt.toISOString(), value: m.diastolic!, ref: ref(m) })) },
      }));
    } else {
      const label = m0.kind === "GLUCOSE" ? tr("Blood sugar, {0} (home readings)", tr(CONTEXT_TEXT[m0.context ?? "RANDOM"])) : tr("Weight (home readings)");
      series.push(withLatest({ key: `DIARY|${key}`, label, unit: m0.unit, source: "DIARY", refLow: null, refHigh: null, points: rows.map((m) => ({ date: m.measuredAt.toISOString(), value: m.value!, ref: ref(m) })) }));
    }
  }
  return series;
}

// ---------------------------------------------------------------------------
export async function saveDiaryEntry(opts: { patientId: string; userId: string; entry: DiaryEntry; channel: "UI" | "VOICE"; source: "PATIENT_REPORTED" | "ASHA_RECORDED" | "CLINICIAN_RECORDED"; at?: Date }) {
  const { patientId, userId, entry, channel, source } = opts;
  const when = opts.at ?? new Date();
  if (entry.type === "measurement") {
    const m: MeasurementDraft = entry.measurement;
    return prisma.healthMeasurement.create({
      data: {
        patientId, kind: m.kind, unit: m.unit, measuredAt: when, source, channel, recordedByUserId: userId,
        ...(m.kind === "BLOOD_PRESSURE" ? { systolic: m.systolic, diastolic: m.diastolic } : { value: m.value }),
        ...(m.kind === "GLUCOSE" ? { context: m.context } : {}),
      },
    });
  }
  const { RED_FLAG_CODES } = await import("@/lib/health-diary");
  return prisma.symptomEntry.create({
    data: { patientId, codes: entry.codes.join(","), description: entry.description, redFlag: entry.codes.some((c) => RED_FLAG_CODES.includes(c)), notedAt: when, source, channel, recordedByUserId: userId },
  });
}
