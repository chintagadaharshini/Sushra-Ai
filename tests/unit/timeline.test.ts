// Diary, timeline and trends APIs against PostgreSQL with the real route handlers (session cookie stubbed).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "sv_session" && jar.value ? { name: n, value: jar.value } : undefined) }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { prisma } from "@/server/db";
import { signSession, hashPassword } from "@/server/crypto";
import { POST as diaryPOST } from "@/app/api/diary/route";
import { GET as timelineGET } from "@/app/api/timeline/route";
import { GET as trendsGET } from "@/app/api/trends/route";

const tag = `tl${Date.now()}`;
const ids = { pt: "", ptUser: "", other: "", doc: "" };
const as = (userId: string) => (jar.value = signSession(userId));
const post = (body: unknown, voice = false) => diaryPOST(new Request("http://x/api/diary", { method: "POST", headers: voice ? { "x-sv-channel": "VOICE" } : {}, body: JSON.stringify(body) }), {});
const get = (fn: typeof timelineGET, qs = "") => fn(new Request(`http://x/api?${qs}`), {});

beforeAll(async () => {
  const pw = hashPassword("Test@12345");
  const mk = async (n: string, phone: string) =>
    prisma.user.create({ data: { role: "PATIENT", email: `${tag}.${n}@t.local`, phone, displayName: n, passwordHash: pw, profile: { create: { fullName: `${n} Test`, gender: "Female", yearOfBirth: 1980, city: "Guntur", state: "Andhra Pradesh", healthId: `SU-${tag}-${n}`, phoneMasked: "x" } } }, include: { profile: true } });
  const a = await mk("Anita", `6${String(Date.now()).slice(-9)}`);
  const b = await mk("Bala", `6${String(Date.now() + 7).slice(-9)}`);
  const d = await prisma.user.create({ data: { role: "DOCTOR", email: `${tag}.doc@t.local`, phone: `9${String(Date.now() + 3).slice(-9)}`, displayName: "Dr", passwordHash: pw, doctorProfile: { create: { fullName: "Dr. TL", registrationNumber: "X", specialization: "GM", facilityName: "F", city: "Guntur" } } } });
  Object.assign(ids, { pt: a.profile!.id, ptUser: a.id, other: b.profile!.id, doc: d.id });
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  jar.value = undefined;
});

describe("diary API", () => {
  it("rejects implausible or malformed values server-side", async () => {
    as(ids.ptUser);
    expect((await post({ type: "measurement", measurement: { kind: "BLOOD_PRESSURE", systolic: 80, diastolic: 120, unit: "mmHg" } })).status).toBe(400);
    expect((await post({ type: "measurement", measurement: { kind: "GLUCOSE", value: 5000, unit: "mg/dL", context: "FASTING" } })).status).toBe(400);
    expect((await post({ type: "symptom", codes: ["NOT_A_CODE"], description: "x y" })).status).toBe(400);
  });
  it("saves patient-reported readings with the channel, and only care roles can't write to the patient diary", async () => {
    as(ids.ptUser);
    for (const [s, d] of [[128, 84], [134, 88]]) expect((await post({ type: "measurement", measurement: { kind: "BLOOD_PRESSURE", systolic: s, diastolic: d, unit: "mmHg" } }, true)).status).toBe(201);
    expect((await post({ type: "measurement", measurement: { kind: "GLUCOSE", value: 110, unit: "mg/dL", context: "FASTING" } })).status).toBe(201);
    expect((await post({ type: "measurement", measurement: { kind: "GLUCOSE", value: 165, unit: "mg/dL", context: "POST_MEAL" } })).status).toBe(201);
    expect((await post({ type: "symptom", codes: ["FEVER", "COUGH"], description: "fever and cough since two days" })).status).toBe(201);
    const rows = await prisma.healthMeasurement.findMany({ where: { patientId: ids.pt } });
    expect(rows.every((r) => r.source === "PATIENT_REPORTED" && r.recordedByUserId === ids.ptUser)).toBe(true);
    expect(rows.filter((r) => r.channel === "VOICE")).toHaveLength(2);
    as(ids.doc);
    expect((await post({ type: "measurement", measurement: { kind: "WEIGHT", value: 60, unit: "kg" } })).status).toBe(403);
  });
});

describe("timeline + trends access", () => {
  it("patient sees own timeline including diary entries, filtered by type", async () => {
    as(ids.ptUser);
    const all = (await (await get(timelineGET)).json()) as { items: { type: string }[] };
    expect(all.items.filter((i) => i.type === "MEASUREMENT")).toHaveLength(4);
    expect(all.items.filter((i) => i.type === "SYMPTOM")).toHaveLength(1);
    const only = (await (await get(timelineGET, "types=SYMPTOM")).json()) as { items: { type: string }[] };
    expect(only.items.every((i) => i.type === "SYMPTOM")).toBe(true);
    const future = (await (await get(timelineGET, "from=2099-01-01")).json()) as { items: unknown[] };
    expect(future.items).toHaveLength(0);
  });
  it("patient cannot read another patient's timeline", async () => {
    as(ids.ptUser);
    expect((await get(timelineGET, `patientId=${ids.other}`)).status).toBe(404);
  });
  it("care team needs active consent", async () => {
    as(ids.doc);
    expect((await get(timelineGET, `patientId=${ids.pt}`)).status).toBe(404);
    expect((await get(trendsGET, `patientId=${ids.pt}`)).status).toBe(404);
    const c = await prisma.consentRecord.create({ data: { patientId: ids.pt, purpose: "CARE_ACCESS", grantedToUserId: ids.doc, grantedTo: "Dr. TL", recordedByUserId: ids.ptUser, status: "GRANTED", scope: "t", expiresAt: new Date(Date.now() + 864e5) } });
    expect((await get(timelineGET, `patientId=${ids.pt}`)).status).toBe(200);
    await prisma.consentRecord.update({ where: { id: c.id }, data: { status: "REVOKED" } });
    expect((await get(timelineGET, `patientId=${ids.pt}`)).status).toBe(404);
  });
  it("trends keep fasting and after-food glucose apart and report previous/latest/change", async () => {
    as(ids.ptUser);
    const { series } = (await (await get(trendsGET)).json()) as { series: { key: string; points: unknown[]; latest?: { value: number; secondary?: number }; previous?: { value: number; secondary?: number } }[] };
    const keys = series.map((s) => s.key);
    expect(keys).toContain("DIARY|GLUCOSE|mg/dL|FASTING");
    expect(keys).toContain("DIARY|GLUCOSE|mg/dL|POST_MEAL");
    const bp = series.find((s) => s.key.startsWith("DIARY|BLOOD_PRESSURE"))!;
    expect(bp.points).toHaveLength(2);
    expect(bp.previous).toMatchObject({ value: 128, secondary: 84 });
    expect(bp.latest).toMatchObject({ value: 134, secondary: 88 });
  });
});
