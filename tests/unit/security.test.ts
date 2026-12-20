// P01 security fixes, tested against the real PostgreSQL test database with the real route handlers
// and dashboard server components. Only the session cookie lookup (next/headers) is stubbed.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server.edge";

const cookieJar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: (name: string) => (name === "sv_session" && cookieJar.value ? { name, value: cookieJar.value } : undefined) }),
}));

import { prisma } from "@/server/db";

/** Final HTML, waiting for nested async server components; React's text markers are removed. */
const render = async (node: ReactNode) => {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<!--.*?-->/g, "");
};
import { signSession, hashPassword } from "@/server/crypto";
import { activeCareConsent, activeCarePatientIds, canViewPatient, getRecordForViewer } from "@/server/care";
import { consentIsActive, professionalVerification } from "@/lib/domain";
import { blockedFor, clear, enforce, hit, resetRateLimits } from "@/server/rate-limit";
import { DoctorDashboard } from "@/components/dashboards/doctor-dashboard";
import { AshaDashboard } from "@/components/dashboards/asha-dashboard";
import { getSessionUser, type SessionUser } from "@/server/session";
import { POST as explainPOST } from "@/app/api/records/[id]/explain/route";
import { POST as loginPOST } from "@/app/api/auth/login/route";

const tag = `sec${Date.now()}`;
const ids = { doctor: "", asha: "", patientUser: "", patient: "", record: "" };
const asUser = async (userId: string) => {
  cookieJar.value = signSession(userId);
  return (await getSessionUser()) as SessionUser;
};

beforeAll(async () => {
  const pw = hashPassword("Test@12345");
  const doctor = await prisma.user.create({
    data: { role: "DOCTOR", email: `${tag}.doc@test.local`, phone: `9${String(Date.now()).slice(-9)}`, displayName: "Dr. Test", passwordHash: pw, doctorProfile: { create: { fullName: "Dr. Secure Test", registrationNumber: "TEST/1", specialization: "General Medicine", facilityName: "Test Clinic", city: "Vijayawada" } } },
  });
  const asha = await prisma.user.create({
    data: { role: "ASHA", email: `${tag}.asha@test.local`, phone: `8${String(Date.now()).slice(-9)}`, displayName: "Asha", passwordHash: pw, ashaProfile: { create: { fullName: "Asha Secure Test", ashaId: "TEST-0001", village: "Testpur", district: "Vijayawada", phcName: "Test PHC" } } },
  });
  const patientUser = await prisma.user.create({
    data: {
      role: "PATIENT", email: `${tag}.pt@test.local`, phone: `7${String(Date.now()).slice(-9)}`, displayName: "Zenobia", passwordHash: pw,
      profile: { create: { fullName: "Zenobia Privacytest", gender: "Female", yearOfBirth: 1990, city: "Vijayawada", state: "Andhra Pradesh", healthId: `SU-TEST-${tag}`, phoneMasked: "+91 ••••• ••000" } },
    },
    include: { profile: true },
  });
  Object.assign(ids, { doctor: doctor.id, asha: asha.id, patientUser: patientUser.id, patient: patientUser.profile!.id });
  for (const [grantee, name] of [[doctor.id, "Dr. Secure Test"], [asha.id, "Asha Secure Test (ASHA)"]] as const)
    await prisma.consentRecord.create({ data: { patientId: ids.patient, purpose: "CARE_ACCESS", grantedToUserId: grantee, grantedTo: name, recordedByUserId: patientUser.id, status: "GRANTED", scope: "test", expiresAt: new Date(Date.now() + 864e5) } });
  const rec = await prisma.healthRecord.create({
    data: { patientId: ids.patient, recordType: "CONSULTATION", category: "consultation", title: "Secret Consultation Title", recordDate: new Date(), facilityName: "Test Clinic", authorType: "CLINICIAN", authorName: "Dr. Secure Test", source: "CLINICIAN_ENTERED", verificationStatus: "CLINICIAN_ENTERED", summary: "test", keywords: "", authorUserId: doctor.id },
  });
  ids.record = rec.id;
  // Eight home visits this month: the old dashboard computed statistics from only the latest six.
  for (let i = 0; i < 8; i++)
    await prisma.healthRecord.create({
      data: { patientId: ids.patient, recordType: "HOME_VISIT", category: "home_visit", title: "ASHA Home Visit", recordDate: new Date(Date.now() - i * 60e3), facilityName: "Home visit · Testpur", authorType: "ASHA", authorName: "Asha Secure Test (ASHA)", source: "ASHA_ENTERED", verificationStatus: "ASHA_RECORDED", summary: "visit", keywords: "", authorUserId: asha.id },
    });
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  cookieJar.value = undefined;
});

beforeEach(() => resetRateLimits());

describe("consent rules (pure)", () => {
  it("only GRANTED and unexpired consents are active", () => {
    const now = new Date("2026-12-05T00:00:00Z");
    expect(consentIsActive({ status: "GRANTED", expiresAt: null }, now)).toBe(true);
    expect(consentIsActive({ status: "GRANTED", expiresAt: "2026-12-06T00:00:00Z" }, now)).toBe(true);
    expect(consentIsActive({ status: "GRANTED", expiresAt: "2026-12-04T00:00:00Z" }, now)).toBe(false);
    expect(consentIsActive({ status: "REVOKED", expiresAt: null }, now)).toBe(false);
  });
});

describe("professional verification is never implied", () => {
  it("only VERIFIED counts as verified; demo and pending accounts are labelled", () => {
    expect(professionalVerification("VERIFIED").verified).toBe(true);
    expect(professionalVerification("DEMO_VERIFIED")).toMatchObject({ verified: false, label: expect.stringMatching(/fictional/i) });
    expect(professionalVerification("PENDING")).toMatchObject({ verified: false, label: "Verification pending" });
    expect(professionalVerification("anything-else").verified).toBe(false);
  });
  it("new ASHA profiles start as PENDING; seeded demo professionals are DEMO_VERIFIED, not VERIFIED", async () => {
    expect((await prisma.ashaProfile.findUniqueOrThrow({ where: { userId: ids.asha } })).verificationStatus).toBe("PENDING");
    expect((await prisma.doctorProfile.findUniqueOrThrow({ where: { userId: ids.doctor } })).verificationStatus).toBe("PENDING");
    const demo = await prisma.doctorProfile.findFirstOrThrow({ where: { user: { email: "dr.srinivas@sushra.in" } } });
    expect(demo.verificationStatus).toBe("DEMO_VERIFIED");
  });
});

describe("ASHA dashboard statistics use all visits", () => {
  it("counts every home visit this month, not just the latest six", async () => {
    const html = await render(await AshaDashboard({ user: await asUser(ids.asha) }));
    expect(html).toMatch(/Home visits this month[\s\S]{0,2000}?text-2xl font-extrabold">8</);
    expect(html).toContain("Verification pending");
  });
});

describe("expired consent removes access", () => {
  it("care access stops at expiry", async () => {
    const c = await prisma.consentRecord.findFirstOrThrow({ where: { patientId: ids.patient, grantedToUserId: ids.doctor } });
    const doc = await asUser(ids.doctor);
    expect(await canViewPatient(doc, ids.patient)).toBe(true);
    await prisma.consentRecord.update({ where: { id: c.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await activeCareConsent(ids.doctor, ids.patient)).toBeNull();
    expect(await canViewPatient(doc, ids.patient)).toBe(false);
    expect(await getRecordForViewer(doc, ids.record)).toBeNull();
    expect(await activeCarePatientIds(ids.doctor)).not.toContain(ids.patient);
    await prisma.consentRecord.update({ where: { id: c.id }, data: { expiresAt: new Date(Date.now() + 864e5) } });
  });

  it("AI report explanation refuses an expired AI consent", async () => {
    const prev = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "test-key-not-used"; // the consent check runs before any provider call
    const lab = await prisma.healthRecord.findFirstOrThrow({ where: { patient: { user: { email: "lakshmi@sushra.in" } }, labResults: { some: {} } } });
    const lakshmi = await prisma.user.findFirstOrThrow({ where: { email: "lakshmi@sushra.in" }, include: { profile: true } });
    const consent = await prisma.consentRecord.create({ data: { patientId: lakshmi.profile!.id, purpose: "AI_REPORT_EXPLANATION", grantedTo: "AI", scope: "test", status: "GRANTED", recordedByUserId: lakshmi.id, expiresAt: new Date(Date.now() - 60_000) } });
    try {
      await asUser(lakshmi.id);
      const res = await explainPOST(new Request("http://x/api", { method: "POST", body: JSON.stringify({ lang: "en", mode: "llm" }) }), { params: Promise.resolve({ id: lab.id }) });
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("CONSENT_REQUIRED");
    } finally {
      await prisma.consentRecord.delete({ where: { id: consent.id } });
      if (prev === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = prev;
    }
  });
});

describe("dashboards hide patients after revocation", () => {
  it("doctor dashboard shows the note while shared and nothing identifying after revoke", async () => {
    const before = await render(await DoctorDashboard({ user: await asUser(ids.doctor) }));
    expect(before).toContain("Zenobia Privacytest");
    await prisma.consentRecord.updateMany({ where: { patientId: ids.patient, grantedToUserId: { in: [ids.doctor, ids.asha] } }, data: { status: "REVOKED" } });
    const after = await render(await DoctorDashboard({ user: await asUser(ids.doctor) }));
    expect(after).not.toContain("Zenobia");
    expect(after).not.toContain("Secret Consultation Title");
    const asha = await render(await AshaDashboard({ user: await asUser(ids.asha) }));
    expect(asha).not.toContain("Zenobia");
  });
});

describe("rate limiting", () => {
  it("blocks after the limit and reports retry time", () => {
    for (let i = 0; i < 10; i++) expect(hit("aiExplain", "u1").ok).toBe(true);
    const r = hit("aiExplain", "u1");
    expect(r.ok).toBe(false);
    expect(() => enforce("aiExplain", "u1")).toThrow(/Too many requests/);
    expect(hit("aiExplain", "u2").ok).toBe(true); // per-user
  });
  it("sign-in is locked per account after repeated wrong passwords, and the right password does not bypass it", async () => {
    const id = `${tag}.pt@test.local`;
    const login = (password: string) => loginPOST(new Request("http://x/api", { method: "POST", headers: { "x-forwarded-for": "10.9.9.9" }, body: JSON.stringify({ identifier: id, password }) }));
    for (let i = 0; i < 8; i++) expect((await login("wrong-password")).status).toBe(401);
    const blocked = await login("Test@12345");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(blockedFor("loginFailAccount", id)).toBeGreaterThan(0);
    clear("loginFailAccount", id);
    clear("loginFailIp", "10.9.9.9");
    expect((await login("Test@12345")).status).toBe(200);
  });
});
