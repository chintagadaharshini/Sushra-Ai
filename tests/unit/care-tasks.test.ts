// Care tasks: state machine (pure) and API rules on PostgreSQL with the real route handlers.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { allowedActions, isOverdue, transition, type TransitionInput } from "@/lib/care-tasks";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "sv_session" && jar.value ? { name: n, value: jar.value } : undefined) }) }));

import { prisma } from "@/server/db";
import { signSession, hashPassword } from "@/server/crypto";
import { POST as createPOST } from "@/app/api/care/patients/[id]/tasks/route";
import { GET as tasksGET } from "@/app/api/tasks/route";
import { PATCH as taskPATCH } from "@/app/api/tasks/[id]/route";

const base: Omit<TransitionInput, "action"> = { status: "PENDING", type: "FOLLOW_UP_VISIT", actorRole: "PATIENT", isCreator: false, isAssignee: false };

describe("state machine", () => {
  it("patients report completion but can never verify", () => {
    expect(transition({ ...base, action: "report_done" })).toMatchObject({ ok: true, to: "PATIENT_REPORTED_DONE" });
    expect(transition({ ...base, status: "PATIENT_REPORTED_DONE", action: "verify", note: "I went there" }).ok).toBe(false);
  });
  it("a referral is not verified by a patient's report or by an ASHA worker — only a doctor, with evidence", () => {
    const ref = { ...base, type: "REFERRAL" as const, status: "PATIENT_REPORTED_DONE" as const };
    expect(transition({ ...ref, action: "verify", actorRole: "ASHA", isAssignee: true, note: "patient told me" }).ok).toBe(false);
    expect(transition({ ...ref, action: "verify", actorRole: "DOCTOR", note: "" }).ok).toBe(false);
    expect(transition({ ...ref, action: "verify", actorRole: "DOCTOR", note: "Discharge summary from district hospital seen" })).toMatchObject({ ok: true, to: "VERIFIED" });
  });
  it("assigned ASHA can verify a follow-up visit; an unassigned ASHA cannot", () => {
    const t = { ...base, status: "PATIENT_REPORTED_DONE" as const, actorRole: "ASHA" as const, note: "Visited and checked BP card" };
    expect(transition({ ...t, action: "verify", isAssignee: true }).ok).toBe(true);
    expect(transition({ ...t, action: "verify", isAssignee: false }).ok).toBe(false);
  });
  it("only the creating doctor cancels; closed tasks never change", () => {
    expect(transition({ ...base, action: "cancel", actorRole: "DOCTOR", isCreator: false }).ok).toBe(false);
    expect(transition({ ...base, action: "cancel", actorRole: "DOCTOR", isCreator: true }).ok).toBe(true);
    for (const status of ["VERIFIED", "CANCELLED"] as const) expect(transition({ ...base, status, action: "report_done" }).ok).toBe(false);
  });
  it("a barrier on a 'done' task reopens it as in progress", () => {
    expect(transition({ ...base, status: "PATIENT_REPORTED_DONE", action: "report_barrier", barrier: "TRANSPORT" })).toMatchObject({ ok: true, to: "IN_PROGRESS" });
  });
  it("UI actions follow the same rules", () => {
    expect(allowedActions({ ...base })).toEqual(["report_done", "report_barrier"]);
    expect(allowedActions({ ...base, status: "PATIENT_REPORTED_DONE", actorRole: "DOCTOR", isCreator: true })).toEqual(["report_barrier", "verify", "reopen", "cancel"]);
  });
  it("overdue = open and past due", () => {
    const now = new Date("2026-12-05T10:00:00Z");
    expect(isOverdue({ status: "PENDING", dueDate: "2026-12-01" }, now)).toBe(true);
    expect(isOverdue({ status: "PATIENT_REPORTED_DONE", dueDate: "2026-12-01" }, now)).toBe(false);
    expect(isOverdue({ status: "PENDING", dueDate: null }, now)).toBe(false);
  });
});

const tag = `ct${Date.now()}`;
const u = { pt: "", ptUser: "", doc: "", doc2: "", asha: "", ashaOther: "" };
const as = (id: string) => (jar.value = signSession(id));
const create = (pid: string, body: unknown, voice = false) => createPOST(new Request("http://x", { method: "POST", headers: voice ? { "x-sv-channel": "VOICE" } : {}, body: JSON.stringify(body) }), { params: Promise.resolve({ id: pid }) });
const patch = (id: string, body: unknown) => taskPATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
const list = async () => ((await (await tasksGET(new Request("http://x/api/tasks"), {})).json()) as { tasks: { id: string; title: string }[] }).tasks;
const future = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);

beforeAll(async () => {
  const pw = hashPassword("Test@12345");
  let n = 0;
  const phone = () => `9${String(Date.now() + ++n).slice(-9)}`;
  const doc = (k: string) => prisma.user.create({ data: { role: "DOCTOR", email: `${tag}.${k}@t.local`, phone: phone(), displayName: k, passwordHash: pw, doctorProfile: { create: { fullName: `Dr ${k}`, registrationNumber: "X", specialization: "GM", facilityName: "F", city: "Guntur" } } } });
  const asha = (k: string) => prisma.user.create({ data: { role: "ASHA", email: `${tag}.${k}@t.local`, phone: phone(), displayName: k, passwordHash: pw, ashaProfile: { create: { fullName: `Asha ${k}`, ashaId: "T-1", village: "V", district: "D", phcName: "P" } } } });
  const pt = await prisma.user.create({ data: { role: "PATIENT", email: `${tag}.pt@t.local`, phone: phone(), displayName: "Pt", passwordHash: pw, profile: { create: { fullName: "Kamala Tasktest", gender: "Female", yearOfBirth: 1970, city: "Guntur", state: "AP", healthId: `SU-${tag}`, phoneMasked: "x" } } }, include: { profile: true } });
  const [d1, d2, a1, a2] = await Promise.all([doc("d1"), doc("d2"), asha("a1"), asha("a2")]);
  Object.assign(u, { pt: pt.profile!.id, ptUser: pt.id, doc: d1.id, doc2: d2.id, asha: a1.id, ashaOther: a2.id });
  for (const g of [d1.id, a1.id]) await prisma.consentRecord.create({ data: { patientId: u.pt, purpose: "CARE_ACCESS", grantedToUserId: g, grantedTo: "x", recordedByUserId: pt.id, status: "GRANTED", scope: "t", expiresAt: new Date(Date.now() + 864e5) } });
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  jar.value = undefined;
});

describe("care task API", () => {
  let taskId = "";
  it("doctor creates a referral assigned to a consented ASHA; voice, unconsented doctors and unconsented ASHA assignment are refused", async () => {
    const body = { type: "REFERRAL", title: "Cardiology review", description: "ECG changes; please see cardiology", referralTo: "Cardiology, District Hospital", dueDate: future, assignedToUserId: u.asha };
    as(u.doc);
    expect((await create(u.pt, body, true)).status).toBe(403);
    expect((await create(u.pt, { ...body, assignedToUserId: u.ashaOther })).status).toBe(400);
    expect((await create(u.pt, { ...body, referralTo: undefined })).status).toBe(400);
    expect((await create(u.pt, { ...body, dueDate: "2020-01-01" })).status).toBe(400);
    const ok = await create(u.pt, body);
    expect(ok.status).toBe(201);
    taskId = ((await ok.json()) as { task: { id: string } }).task.id;
    as(u.doc2);
    expect((await create(u.pt, body)).status).toBe(404);
    as(u.ptUser);
    expect((await create(u.pt, body)).status).toBe(403);
  });
  it("patient sees and reports done; that does NOT verify the referral", async () => {
    as(u.ptUser);
    expect((await list()).map((t) => t.id)).toContain(taskId);
    expect((await patch(taskId, { action: "verify", note: "I attended" })).status).toBe(409);
    const r = await patch(taskId, { action: "report_done" });
    expect(((await r.json()) as { task: { status: string } }).task.status).toBe("PATIENT_REPORTED_DONE");
  });
  it("assigned ASHA sees it but cannot verify a referral; an unrelated ASHA cannot see it", async () => {
    as(u.asha);
    expect((await list()).map((t) => t.id)).toContain(taskId);
    expect((await patch(taskId, { action: "verify", note: "patient says she went" })).status).toBe(409);
    as(u.ashaOther);
    expect(await list()).toHaveLength(0);
    expect((await patch(taskId, { action: "start" })).status).toBe(404);
  });
  it("doctor verifies with evidence; every change is logged as an event", async () => {
    as(u.doc);
    expect((await patch(taskId, { action: "verify" })).status).toBe(409);
    const r = await patch(taskId, { action: "verify", note: "Cardiology OPD note received" });
    expect(r.status).toBe(200);
    const events = await prisma.careTaskEvent.findMany({ where: { taskId }, orderBy: { createdAt: "asc" } });
    expect(events.map((e) => e.action)).toEqual(["CREATED", "PATIENT_REPORTED_DONE", "VERIFIED"]);
    expect(events.map((e) => e.actorRole)).toEqual(["DOCTOR", "PATIENT", "DOCTOR"]);
    expect((await patch(taskId, { action: "cancel" })).status).toBe(409); // closed
  });
  it("access ends with consent", async () => {
    await prisma.consentRecord.updateMany({ where: { patientId: u.pt, grantedToUserId: u.asha }, data: { status: "REVOKED" } });
    as(u.asha);
    expect(await list()).toHaveLength(0);
  });
});
