// R2 trends engine: every laboratory test the report parser recognises, through the real /api/trends
// route and PostgreSQL (session cookie stubbed). All values are synthetic.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "sv_session" && jar.value ? { name: n, value: jar.value } : undefined) }) }));

import { prisma } from "@/server/db";
import { signSession } from "@/server/crypto";
import { GET } from "@/app/api/trends/route";
import { unitKey, type TrendSeries } from "@/server/health-timeline";
import { inTrendGroup, TREND_GROUPS } from "@/lib/trend-groups";

// Written out on purpose (not imported from the parser), so dropping a code from the parser fails here.
const UNITS: Record<string, string> = {
  HGB: "g/dL", RBC: "million/µL", WBC: "×10³/µL", PLT: "×10³/µL", MCV: "fL",
  FBS: "mg/dL", PPBS: "mg/dL", RBS: "mg/dL", HBA1C: "%",
  TCHOL: "mg/dL", LDL: "mg/dL", HDL: "mg/dL", TG: "mg/dL",
  TSH: "µIU/mL", FT4: "ng/dL",
  CREAT: "mg/dL", UREA: "mg/dL", NA: "mmol/L", K: "mmol/L",
};
const CODES = Object.keys(UNITS);

const tag = `tr${Date.now()}`;
let seq = 0;
const mkUser = (role: string, name: string) =>
  prisma.user.create({
    data: {
      role, email: `${tag}.${name}@t.local`, phone: `7${String(Date.now() + seq++).slice(-9)}`, displayName: name, passwordHash: "x",
      ...(role === "PATIENT" ? { profile: { create: { fullName: `${name} Test`, gender: "Female", yearOfBirth: 1980, city: "Guntur", state: "Andhra Pradesh", healthId: `SU-${tag}-${name}`, phoneMasked: "x" } } } : {}),
      ...(role === "DOCTOR" ? { doctorProfile: { create: { fullName: name, registrationNumber: "X", specialization: "GM", facilityName: "F", city: "Guntur" } } } : {}),
      ...(role === "ASHA" ? { ashaProfile: { create: { fullName: name, ashaId: "T-1", village: "V", district: "D", phcName: "P" } } } : {}),
    },
    include: { profile: true },
  });
const mkPatient = async (name: string) => {
  const u = await mkUser("PATIENT", name);
  return { userId: u.id, id: u.profile!.id };
};
type Lab = { code: string; value: number | null; unit?: string; low?: number | null; high?: number | null };
const report = (patientId: string, date: string, labs: Lab[]) =>
  prisma.healthRecord.create({
    data: {
      patientId, recordType: "LAB_REPORT", category: "blood_test", title: "Lab", recordDate: new Date(`${date}T06:00:00Z`), facilityName: "Lab", authorType: "LABORATORY", authorName: "Lab", summary: "s", source: "PROVIDER", verificationStatus: "UNVERIFIED",
      labResults: { create: labs.map((l) => ({ testCode: l.code, testName: l.code, value: l.value, valueText: l.value === null ? "<0.01" : null, unit: l.unit ?? UNITS[l.code], refLow: l.low ?? null, refHigh: l.high ?? null })) },
    },
  });
const trends = async (userId: string, qs = "") => {
  jar.value = signSession(userId);
  const res = await GET(new Request(`http://x/api/trends?${qs}`), {});
  return { status: res.status, series: res.status === 200 ? ((await res.json()) as { series: TrendSeries[] }).series : [] };
};
const keys = (s: TrendSeries[]) => s.map((x) => x.key).sort();

let full: { userId: string; id: string };
let recordIds: string[];

beforeAll(async () => {
  full = await mkPatient("Full");
  // Inserted out of date order on purpose.
  const all = (n: number) => CODES.map((code) => ({ code, value: n, low: 1, high: 9 }));
  const mar = await report(full.id, "2026-03-01", all(3));
  const jan = await report(full.id, "2026-01-01", all(1));
  const feb = await report(full.id, "2026-02-01", all(2));
  recordIds = [jan.id, feb.id, mar.id];
  const home = { patientId: full.id, source: "PATIENT_REPORTED", channel: "UI", recordedByUserId: full.userId, measuredAt: new Date("2026-02-10T06:00:00Z") };
  await prisma.healthMeasurement.createMany({
    data: [
      { ...home, kind: "BLOOD_PRESSURE", systolic: 130, diastolic: 85, unit: "mmHg" },
      { ...home, kind: "GLUCOSE", value: 110, unit: "mg/dL", context: "FASTING" },
      { ...home, kind: "WEIGHT", value: 60, unit: "kg" },
    ],
  });
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  jar.value = undefined;
});

describe("laboratory series", () => {
  it.each(CODES)("charts %s across reports, oldest first, linked to the original records", async (code) => {
    const { series } = await trends(full.userId, `kinds=${code}`);
    expect(keys(series)).toEqual([`LAB|${code}|${UNITS[code]}`]); // exact match: nothing else comes back
    const [s] = series;
    expect(s.source).toBe("LAB");
    expect(s.points.map((p) => p.value)).toEqual([1, 2, 3]);
    expect(s.points.map((p) => p.ref.href)).toEqual(recordIds.map((id) => `/records/${id}`));
    expect(s).toMatchObject({ refLow: 1, refHigh: 9, previous: { value: 2 }, latest: { value: 3 } });
  });

  it("returns all 19 laboratory series plus the separate home readings when unfiltered", async () => {
    const { series } = await trends(full.userId);
    expect(keys(series.filter((s) => s.source === "LAB"))).toEqual(CODES.map((c) => `LAB|${c}|${UNITS[c]}`).sort());
    expect(keys(series.filter((s) => s.source === "DIARY"))).toEqual(["DIARY|BLOOD_PRESSURE|mmHg|", "DIARY|GLUCOSE|mg/dL|FASTING", "DIARY|WEIGHT|kg|"]);
  });

  it("never treats a filter as a substring", async () => {
    expect(keys((await trends(full.userId, "kinds=K")).series)).toEqual(["LAB|K|mmol/L"]);
    for (const partial of ["L", "LAB", "DIARY", "CHOL", "mg", "%7C"]) expect((await trends(full.userId, `kinds=${partial}`)).series).toEqual([]);
  });

  it("combines several exact filters, laboratory and home", async () => {
    const { series } = await trends(full.userId, "kinds=FBS,GLUCOSE,NA");
    expect(keys(series)).toEqual(["DIARY|GLUCOSE|mg/dL|FASTING", "LAB|FBS|mg/dL", "LAB|NA|mmol/L"]);
  });

  it("applies the date range", async () => {
    const { series } = await trends(full.userId, "kinds=K&from=2026-01-15&to=2026-02-15");
    expect(series[0].points.map((p) => p.value)).toEqual([2]);
  });
});

describe("filter groups", () => {
  const EXPECTED: Record<string, string[]> = {
    "Blood pressure": ["DIARY|BLOOD_PRESSURE|mmHg|"],
    "Blood sugar": ["DIARY|GLUCOSE|mg/dL|FASTING", ...["FBS", "PPBS", "RBS", "HBA1C"].map((c) => `LAB|${c}|${UNITS[c]}`)],
    Weight: ["DIARY|WEIGHT|kg|"],
    ...Object.fromEntries(Object.entries({
      Haemoglobin: ["HGB"],
      "Blood count": ["HGB", "RBC", "WBC", "PLT", "MCV"],
      Cholesterol: ["TCHOL", "LDL", "HDL", "TG"],
      Thyroid: ["TSH", "FT4"],
      "Kidney and electrolytes": ["CREAT", "UREA", "NA", "K"],
    }).map(([g, codes]) => [g, codes.map((c) => `LAB|${c}|${UNITS[c]}`)])),
  };

  it("offers exactly the agreed filters", () => {
    expect(TREND_GROUPS.map((g) => g.label)).toEqual(["All", ...Object.keys(EXPECTED)]);
  });

  it.each(Object.keys(EXPECTED))("%s shows exactly its own series", async (label) => {
    const { series } = await trends(full.userId);
    const group = TREND_GROUPS.find((g) => g.label === label)!;
    expect(keys(series.filter((s) => inTrendGroup(s.key, group)))).toEqual([...EXPECTED[label]].sort());
    expect(keys((await trends(full.userId, `kinds=${group.kinds}`)).series)).toEqual([...EXPECTED[label]].sort()); // API agrees
  });

  it("All shows everything, and every series is reachable from a specific filter", async () => {
    const { series } = await trends(full.userId);
    expect(series).toHaveLength(22);
    expect(series.every((s) => inTrendGroup(s.key, TREND_GROUPS[0]))).toBe(true);
    expect(series.filter((s) => !TREND_GROUPS.slice(1).some((g) => inTrendGroup(s.key, g)))).toEqual([]);
  });

  it("potassium matches only the exact code", () => {
    const k = { id: "t", label: "t", kinds: ["K"] };
    expect(inTrendGroup("LAB|K|mmol/L", k)).toBe(true);
    for (const key of ["LAB|X_VITAMIN_K|K", "LAB|CK|U/L", "LAB|WBC|K/µL", "DIARY|WEIGHT|KG|"]) expect(inTrendGroup(key, k)).toBe(false);
  });
});

describe("unit keys", () => {
  it.each([
    ["×10³/µL", "10^3/uL", "10³/μL", "x10^3/µL", "10^3 / ul"],
    ["cells/µL", "cells/uL", "cells/μl"],
    ["µIU/mL", "uIU/ml"],
    ["mg/dL", "mg/dl"],
    ["fL", "fl"],
  ])("treats spellings of %s as one unit", (...units) => {
    expect(new Set(units.map(unitKey)).size).toBe(1);
  });

  it("keeps different units and scale factors apart", () => {
    const units = ["cells/µL", "10^3/uL", "10^6/uL", "10^9/L", "103/uL", "million/µL", "lakh/cumm", "cells/cumm", "/cumm", "mg/dL", "g/dL", "mmol/L", "µmol/L", "mEq/L", "mIU/mL", "µIU/mL", "mIU/L", "mU/L", "MU/L", "U/L", "%"];
    expect(new Set(units.map(unitKey)).size).toBe(units.length);
  });
});

describe("comparability", () => {
  it("keeps different platelet units in separate series without converting", async () => {
    const p = await mkPatient("Units");
    await report(p.id, "2026-01-01", [{ code: "PLT", value: 245, unit: "×10³/µL" }]);
    await report(p.id, "2026-02-01", [{ code: "PLT", value: 2.5, unit: "lakh/cumm" }]);
    await report(p.id, "2026-03-01", [{ code: "PLT", value: 250000, unit: "cells/µL" }]);
    const { series } = await trends(p.userId, "kinds=PLT");
    expect(Object.fromEntries(series.map((s) => [s.unit, s.points.map((x) => x.value)]))).toEqual({ "×10³/µL": [245], "lakh/cumm": [2.5], "cells/µL": [250000] });
  });

  it("never merges cells/µL with 10^3/uL", async () => {
    const p = await mkPatient("Scale");
    await report(p.id, "2026-01-01", [{ code: "PLT", value: 250000, unit: "cells/µL" }, { code: "WBC", value: 7200, unit: "cells/uL" }]);
    await report(p.id, "2026-02-01", [{ code: "PLT", value: 245, unit: "10^3/uL" }, { code: "WBC", value: 7.1, unit: "10^3/uL" }]);
    const { series } = await trends(p.userId);
    expect(keys(series)).toEqual(["LAB|PLT|10^3/uL", "LAB|PLT|cells/µL", "LAB|WBC|10^3/uL", "LAB|WBC|cells/uL"]);
    expect(series.every((s) => s.points.length === 1)).toBe(true);
  });

  it("joins spellings of the same unit, leaving values untouched", async () => {
    const p = await mkPatient("Spelling");
    for (const [i, unit] of ["×10³/µL", "10^3/uL", "10³/μL"].entries()) await report(p.id, `2026-0${i + 1}-01`, [{ code: "PLT", value: 240 + i, unit }]);
    const { series } = await trends(p.userId);
    expect(series).toHaveLength(1);
    expect(series[0].points.map((x) => x.value)).toEqual([240, 241, 242]);
  });

  it("draws no reference range when it is missing or differs between reports", async () => {
    const p = await mkPatient("Ranges");
    await report(p.id, "2026-01-01", [{ code: "CREAT", value: 0.9 }, { code: "TSH", value: 2, low: 0.4, high: 4 }, { code: "HDL", value: 46, low: 40 }]);
    await report(p.id, "2026-02-01", [{ code: "CREAT", value: 1.0 }, { code: "TSH", value: 3, low: 0.5, high: 5 }, { code: "HDL", value: 48, low: 40 }]);
    const by = Object.fromEntries((await trends(p.userId)).series.map((s) => [s.key.split("|")[1], s]));
    expect(by.CREAT).toMatchObject({ refLow: null, refHigh: null });
    expect(by.TSH).toMatchObject({ refLow: null, refHigh: null });
    expect(by.HDL).toMatchObject({ refLow: 40, refHigh: null });
  });

  it("skips results without a number and tests the parser does not know", async () => {
    const p = await mkPatient("Skips");
    await report(p.id, "2026-01-01", [{ code: "TSH", value: null }, { code: "X_VITAMIN_D", value: 20, unit: "ng/mL" }]);
    expect((await trends(p.userId)).series).toEqual([]);
  });
});

describe("access", () => {
  it("returns an empty list for a patient with no data", async () => {
    const p = await mkPatient("Empty");
    expect(await trends(p.userId)).toEqual({ status: 200, series: [] });
  });

  it("never returns another patient's results", async () => {
    const p = await mkPatient("Other");
    const r = await report(p.id, "2026-01-01", [{ code: "K", value: 4.4 }]);
    const { series } = await trends(p.userId);
    expect(series.flatMap((s) => s.points.map((x) => x.ref.href))).toEqual([`/records/${r.id}`]);
    expect((await trends(p.userId, `patientId=${full.id}`)).status).toBe(404);
  });

  it.each(["DOCTOR", "ASHA"])("%s sees trends only while consent is active", async (role) => {
    const u = await mkUser(role, role);
    const qs = `patientId=${full.id}&kinds=K`;
    expect((await trends(u.id, qs)).status).toBe(404);
    const c = await prisma.consentRecord.create({ data: { patientId: full.id, purpose: "CARE_ACCESS", grantedToUserId: u.id, grantedTo: role, recordedByUserId: full.userId, status: "GRANTED", scope: "t", expiresAt: new Date(Date.now() + 864e5) } });
    const ok = await trends(u.id, qs);
    expect(ok.series[0].points.map((p) => p.ref.href)).toEqual(recordIds.map((id) => `/patients/${full.id}/records/${id}`));
    await prisma.consentRecord.update({ where: { id: c.id }, data: { status: "REVOKED" } });
    expect((await trends(u.id, qs)).status).toBe(404);
  });
});
