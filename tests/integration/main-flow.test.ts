// The main user journey, end to end through the real route handlers, real session cookies and a real
// PostgreSQL: a new patient signs up, uploads a lab report, sees the trend, shares it by QR code, a doctor
// and an ASHA worker act on it, the patient takes access back, and the administrator sees the trail.
// Nothing in the app is mocked; only Next's cookie store is replaced by a small one per person.
import fs from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "sv_session" && session.value ? { name: n, value: session.value } : undefined) }) }));

import { SEED_PASSWORD } from "../../prisma/seed";
import { prisma } from "@/server/db";
import { resetRateLimits } from "@/server/rate-limit";
import { handleUtterance, type ExecDeps } from "@/lib/voice/executor";
import * as register from "@/app/api/auth/register/route";
import * as login from "@/app/api/auth/login/route";
import * as logout from "@/app/api/auth/logout/route";
import * as me from "@/app/api/me/route";
import * as reports from "@/app/api/reports/route";
import * as confirm from "@/app/api/reports/[id]/confirm/route";
import * as records from "@/app/api/records/route";
import * as record from "@/app/api/records/[id]/route";
import * as explain from "@/app/api/records/[id]/explain/route";
import * as fhir from "@/app/api/records/[id]/fhir/route";
import * as trends from "@/app/api/trends/route";
import * as timeline from "@/app/api/timeline/route";
import * as diary from "@/app/api/diary/route";
import * as directory from "@/app/api/care/directory/route";
import * as shareLinks from "@/app/api/share-links/route";
import * as revokeLink from "@/app/api/share-links/[id]/revoke/route";
import * as openShare from "@/app/api/share/route";
import * as consents from "@/app/api/consents/route";
import * as patients from "@/app/api/care/patients/route";
import * as careRecords from "@/app/api/care/patients/[id]/records/route";
import * as careTasks from "@/app/api/care/patients/[id]/tasks/route";
import * as task from "@/app/api/tasks/[id]/route";
import * as assisted from "@/app/api/care/register-patient/route";
import * as reminders from "@/app/api/reminders/route";
import * as reminder from "@/app/api/reminders/[id]/route";
import * as facilities from "@/app/api/facilities/route";
import * as appointments from "@/app/api/appointments/route";
import * as appointment from "@/app/api/appointments/[id]/route";
import * as preferences from "@/app/api/preferences/route";
import * as adminAudit from "@/app/api/admin/audit/route";

type Handler = (req: Request, ctx: never) => Promise<Response>;
type Options = { body?: unknown; id?: string; query?: string; voice?: boolean };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reply = { status: number; data: any };

async function call(handler: unknown, { body, id, query = "", voice }: Options = {}): Promise<Reply> {
  const form = body instanceof FormData;
  const req = new Request(`http://localhost:3000/api/test${query}`, {
    method: body === undefined ? "GET" : "POST",
    headers: voice ? { "x-sv-channel": "VOICE" } : {},
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  const res = await (handler as Handler)(req, { params: Promise.resolve({ id }) } as never);
  const cookie = res.headers.get("set-cookie")?.match(/sv_session=([^;]*)/);
  if (cookie) session.value = cookie[1] || undefined;
  return { status: res.status, data: await res.json().catch(() => null) };
}

/** Signs in through the login route; later calls carry that person's cookie. */
async function signIn(identifier: string, password = SEED_PASSWORD) {
  session.value = undefined;
  const r = await call(login.POST, { body: { identifier, password } });
  expect(r.status).toBe(200);
}

const stamp = String(Date.now());
const PATIENT = { role: "PATIENT", fullName: "Meena Flowtest", email: `flow${stamp}@t.local`, phone: `9${stamp.slice(-9)}`, password: "Flow@12345", preferredLanguage: "te", gender: "Female", yearOfBirth: 1984, city: "Vijayawada" };
const HELPED_PHONE = `8${stamp.slice(-9)}`;
const DOCTOR = "dr.srinivas@sushra.in";
const ASHA = "padma.asha@sushra.in";
const inDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const asPatient = () => signIn(PATIENT.email, PATIENT.password);
const flow = { recordId: "", patientId: "", token: "", linkId: "", taskId: "" };

beforeEach(() => resetRateLimits());
afterAll(async () => {
  await prisma.user.deleteMany({ where: { phone: { in: [PATIENT.phone, HELPED_PHONE] } } });
  session.value = undefined;
});

// The steps build on each other and run in order.
describe("main user flow: report → trend → QR share → doctor → ASHA → revoke → audit", () => {
  it("1. a new patient registers and is signed in", async () => {
    expect((await call(me.GET)).status).toBe(401);
    expect((await call(register.POST, { body: { ...PATIENT, password: "short" } })).status).toBe(400);
    expect((await call(register.POST, { body: PATIENT })).status).toBe(201);
    expect((await call(me.GET)).status).toBe(200);
    expect((await call(register.POST, { body: PATIENT })).status).toBe(409);
    flow.patientId = (await prisma.patientProfile.findFirstOrThrow({ where: { user: { email: PATIENT.email } } })).id;
  });

  it("2. uploads a lab report PDF, checks the values and saves them", async () => {
    const form = new FormData();
    form.append("file", new File([new Uint8Array(fs.readFileSync("samples/reports/synthetic-cbc-report.pdf"))], "report.pdf", { type: "application/pdf" }));
    const up = await call(reports.POST, { body: form });
    expect(up.status).toBe(201);
    expect((await call(records.GET)).data.records).toHaveLength(0); // nothing is saved before the patient confirms

    const { rows, reportDate } = up.data.draft;
    const clean = rows.map((r: Record<string, unknown>) => ({ name: r.name, code: r.code, value: r.value, unit: r.unit, refLow: r.refLow, refHigh: r.refHigh, sourceLine: r.sourceLine }));
    const saved = await call(confirm.POST, { id: up.data.uploadId, body: { title: "CBC", reportDate, rows: clean } });
    expect(saved.status).toBe(201);
    flow.recordId = saved.data.recordId;
  });

  it("3. sees the result explained in Telugu, as a trend and on the timeline", async () => {
    const e = await call(explain.POST, { id: flow.recordId, body: { lang: "te" } });
    expect(e.status).toBe(200);
    expect(JSON.stringify(e.data)).toMatch(/[\u0c00-\u0c7f]/);
    const t = await call(trends.GET);
    expect(t.data.series.map((s: { key: string }) => s.key).join()).toContain("HGB");
    expect((await call(diary.POST, { body: { type: "measurement", measurement: { kind: "BLOOD_PRESSURE", systolic: 128, diastolic: 82, unit: "mmHg" } } })).status).toBe(201);
    expect((await call(timeline.GET)).data.items.length).toBeGreaterThanOrEqual(2);
    expect((await call(fhir.GET, { id: flow.recordId })).data).toMatchObject({ resourceType: "Bundle" });
  });

  it("4. the voice assistant opens that report from a spoken request", async () => {
    let path = "/dashboard";
    let context = { visibleRecordIds: [] as string[] };
    const deps = {
      lang: "te", role: () => "PATIENT", get ctx() { return context; }, setCtx: (p: object) => { context = { ...context, ...p }; }, setLang: () => {},
      pathname: () => path, navigate: (p: string) => { path = p.split("?")[0]; }, back: () => {}, waitFor: async (ok: () => boolean) => ok(), scroll: () => "moved",
      forms: { get: () => undefined }, facilityResult: () => undefined, now: () => Date.now(),
      api: { listRecords: async () => (await call(records.GET)).data.records, audit: () => {} },
    } as unknown as ExecDeps;
    const reply = await handleUtterance("నా తాజా బ్లడ్ టెస్ట్ రిపోర్ట్ చూపించు", deps);
    expect(path, JSON.stringify(reply)).toBe(`/records/${flow.recordId}`);
  });

  it("5. shares it by QR link; only a doctor can open it and every view is logged", async () => {
    const made = await call(shareLinks.POST, { body: { recordIds: [flow.recordId], minutes: 15 } });
    expect(made.status).toBe(201);
    flow.token = new URL(made.data.url).hash.slice(1);
    flow.linkId = made.data.id;
    expect((await call(openShare.POST, { body: { token: flow.token } })).status).toBe(403); // the patient is not a doctor

    await signIn(DOCTOR);
    const seen = await call(openShare.POST, { body: { token: flow.token } });
    expect(seen.status).toBe(200);
    expect(seen.data.patient).toBe(PATIENT.fullName);
    expect(seen.data.records[0].labs.length).toBeGreaterThan(0);
    expect((await call(record.GET, { id: flow.recordId })).status).toBe(404); // the link opens nothing else
    expect((await call(careTasks.GET, { id: flow.patientId })).data.tasks).toEqual([]);
  });

  it("6. gives the doctor and the ASHA worker ongoing access, on screen only", async () => {
    await asPatient();
    const people = (await call(directory.GET)).data.people as { userId: string; name: string }[];
    for (const who of ["Srinivas", "Padma"]) {
      const body = { action: "share", granteeUserId: people.find((p) => p.name.includes(who))!.userId, days: 30 };
      expect((await call(consents.POST, { body, voice: true })).status).toBe(403);
      expect((await call(consents.POST, { body })).status).toBe(201);
    }
  });

  it("7. the doctor reads the record, writes a prescription and asks for a follow-up visit", async () => {
    await signIn(DOCTOR);
    expect((await call(patients.GET, { query: "?q=Flowtest" })).data.patients).toHaveLength(1);
    expect((await call(record.GET, { id: flow.recordId })).status).toBe(200);
    const rx = { kind: "PRESCRIPTION", medications: [{ name: "Iron tablet", dose: "1 tablet", frequency: "Once daily", duration: "30 days" }] };
    expect((await call(careRecords.POST, { id: flow.patientId, body: rx, voice: true })).status).toBe(403);
    expect((await call(careRecords.POST, { id: flow.patientId, body: rx })).status).toBe(201);
    expect((await call(careRecords.POST, { id: flow.patientId, body: { kind: "CONSULTATION", chiefComplaint: "Tiredness", plan: ["Repeat CBC"] } })).status).toBe(201);
    const t = await call(careTasks.POST, { id: flow.patientId, body: { type: "FOLLOW_UP_VISIT", title: "Repeat CBC", description: "Check haemoglobin again", dueDate: inDays(14) } });
    expect(t.status).toBe(201);
    flow.taskId = t.data.task.id;
  });

  it("8. the ASHA worker records a home visit and a reminder after confirming by voice", async () => {
    await signIn(ASHA);
    expect((await call(careRecords.POST, { id: flow.patientId, body: { kind: "HOME_VISIT", systolic: 126, diastolic: 80, weightKg: 58 }, voice: true })).status).toBe(201);
    const r = await call(reminders.POST, { body: { title: "BP check", dueAt: new Date(Date.now() + 864e5).toISOString(), patientId: flow.patientId }, voice: true });
    expect(r.status).toBe(201);
    expect((await call(reminder.GET, { id: r.data.reminder.id })).status).toBe(200);
    expect((await call(reminder.PATCH, { id: r.data.reminder.id, body: { status: "DONE" } })).status).toBe(200);
    expect((await call(reminders.GET, { query: "?status=done" })).data.reminders.map((x: { id: string }) => x.id)).toContain(r.data.reminder.id);
  });

  it("9. the patient reports the follow-up done and the doctor confirms it", async () => {
    await asPatient();
    expect((await call(records.GET)).data.records).toHaveLength(4); // report, prescription, consultation, home visit
    expect((await call(task.PATCH, { id: flow.taskId, body: { action: "report_done" } })).status).toBe(200);
    await signIn(DOCTOR);
    expect((await call(task.PATCH, { id: flow.taskId, body: { action: "verify", note: "Repeat CBC seen" } })).data.task.status).toBe("VERIFIED");
  });

  it("10. the patient takes back the QR link and the access; both stop at once", async () => {
    await asPatient();
    expect((await call(revokeLink.POST, { id: flow.linkId, body: {} })).status).toBe(200);
    const list = (await call(consents.GET)).data.consents as { id: string; purpose: string }[];
    for (const c of list.filter((x) => x.purpose === "CARE_ACCESS")) expect((await call(consents.POST, { body: { action: "revoke", id: c.id } })).status).toBe(200);
    const log = (await call(shareLinks.GET)).data.events.map((e: { event: string }) => e.event);
    expect(log).toEqual(expect.arrayContaining(["LINK_CREATED", "VIEWED", "REVOKED"]));

    await signIn(DOCTOR);
    expect((await call(openShare.POST, { body: { token: flow.token } })).status).toBe(410);
    expect((await call(record.GET, { id: flow.recordId })).status).toBe(404);
    await signIn(ASHA);
    expect((await call(careRecords.POST, { id: flow.patientId, body: { kind: "HOME_VISIT", weightKg: 58 } })).status).toBe(404);
  });

  it("11. the administrator sees who did what, without health data", async () => {
    await signIn("admin@sushra.in");
    const r = await call(adminAudit.GET, { query: "?limit=100" });
    const actions = r.data.events.map((e: { action: string }) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["REGISTERED_PATIENT", "REPORT_UPLOAD_CONFIRMED", "HOME_VISIT_RECORDED", "CARE_ACCESS_REVOKED"]));
    expect(JSON.stringify(r.data)).not.toMatch(/Flowtest|haemoglobin|Iron tablet|@t\.local/i);
    expect((await call(logout.POST, { body: {} })).status).toBe(200);
    expect((await call(me.GET)).status).toBe(401);
  });
});

describe("other everyday actions", () => {
  it("a patient asks for an appointment, cancels it and changes the language", async () => {
    await signIn("lakshmi@sushra.in");
    const list = (await call(facilities.GET, { query: "?city=Vijayawada" })).data.facilities as { id: string }[];
    expect(list.length).toBeGreaterThan(0);
    const body = { facilityId: list[0].id, department: "General Medicine", preferredDate: inDays(3) };
    expect((await call(appointments.POST, { body, voice: true })).status).toBe(403); // a person submits, not the assistant
    const made = await call(appointments.POST, { body });
    expect(made.data.appointment.status).toBe("REQUESTED");
    expect((await call(appointments.GET)).data.appointments.map((a: { id: string }) => a.id)).toContain(made.data.appointment.id);
    expect((await call(appointment.PATCH, { id: made.data.appointment.id, body: { action: "cancel" } })).status).toBe(200);
    expect((await call(appointment.PATCH, { id: made.data.appointment.id, body: { action: "cancel" } })).status).toBe(409);
    expect((await call(preferences.PATCH, { body: { preferredLanguage: "hi" } })).data.preferences.preferredLanguage).toBe("hi");
    expect((await call(preferences.PATCH, { body: { role: "ADMIN" } })).status).toBe(400);
  });

  it("an ASHA worker registers a patient who then signs in with the one-time password", async () => {
    await signIn(ASHA);
    const body = { fullName: "Ravi Helped", phone: HELPED_PHONE, gender: "Male", yearOfBirth: 1970, city: "Vijayawada", consentConfirmed: true };
    expect((await call(assisted.POST, { body: { ...body, consentConfirmed: false } })).status).toBe(400);
    const made = await call(assisted.POST, { body });
    expect(made.status).toBe(201);
    await signIn(HELPED_PHONE, made.data.temporaryPassword);
    expect((await call(records.GET)).data.records).toHaveLength(0);
  });
});
