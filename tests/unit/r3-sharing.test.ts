import { buildTrends } from "../../src/server/health-timeline";
import { test, expect, vi, afterEach } from "vitest";
import { randomBytes } from "node:crypto";
import { seal, unseal } from "../../src/server/record-cipher";
import { prisma } from "../../src/server/db";
import { digest, view } from "../../src/server/share";
import { POST, GET } from "../../src/app/api/share-links/route";
import { POST as revoke } from "../../src/app/api/share-links/[id]/revoke/route";
import { resetRateLimits } from "../../src/server/rate-limit";

const state = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("../../src/server/session", () => ({
  getSessionUser: async () => state.user,
  displayNameOf: (u: { displayName: string }) => u.displayName,
}));
afterEach(() => {
  vi.unstubAllEnvs();
  resetRateLimits();
  state.user = null;
});
test("randomized encryption authenticates bytes and field labels", () => {
  vi.stubEnv("DATA_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  const bytes = Buffer.from([0, 255, 128, 1]);
  const a = seal(bytes, "file");
  expect(unseal(a, "file")).toEqual(bytes);
  expect(a).not.toBe(seal(bytes, "file"));
  expect(() => unseal(a, "notes")).toThrow();
  const parts = a.split(":");
  parts[3] = (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);
  expect(() => unseal(parts.join(":"), "file")).toThrow();
  expect(digest("abc")).toBe(
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});
test("doctor access, ownership, audit, expiry, revocation and throttling", async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "55432" ||
    url.pathname !== "/sushra_regression" ||
    url.search
  )
    throw Error("Requires isolated sushra_regression");
  vi.stubEnv("APP_BASE_URL", "https://example.invalid");
  const patient = await prisma.user.findUniqueOrThrow({
    where: { email: "lakshmi@sushra.in" },
    include: { profile: true },
  });
  const doctor = await prisma.user.findUniqueOrThrow({
    where: { email: "dr.srinivas@sushra.in" },
  });
  const pid = patient.profile!.id;
  const record = await prisma.healthRecord.findFirstOrThrow({
    where: { patientId: pid, labResults: { some: {} } },
    include: { labResults: true },
  });
  const req = new Request("https://example.invalid/api/share");
  const create = (id: string, minutes = 15) =>
    POST(
      new Request("https://example.invalid/api/share-links", {
        method: "POST",
        body: JSON.stringify({ recordIds: [id], minutes }),
      }),
      {},
    );
  state.user = patient;
  expect((await create("not-owned")).status).toBe(403);
  vi.stubEnv("SHARE_DEMO_MINUTE", "false");
  expect((await create(record.id, 1)).status).toBe(400);
  vi.stubEnv("SHARE_DEMO_MINUTE", "true");
  const result = await create(record.id, 1);
  expect(result.status).toBe(201);
  const link = await result.json(),
    token = new URL(link.url).hash.slice(1);
  expect(token).toMatch(/^[\w-]{43}$/);
  const stored = await prisma.shareLink.findUniqueOrThrow({
    where: { id: link.id },
  });
  expect(stored.tokenHash).toBe(digest(token));
  const list = await (await GET(req, {})).text();
  expect(list).not.toContain(token);
  expect(list).not.toContain(stored.tokenHash);
  expect((await view(req, token)).status).toBe(403);
  state.user = doctor;
  expect((await create(record.id)).status).toBe(403);
  expect((await view(req, "unknown")).status).toBe(404);
  const opened = await view(req, token);
  expect(opened.headers.get("cache-control")).toContain("no-store");
  expect(opened.status).toBe(200);
  const body = await opened.json();
  expect(body.records).toHaveLength(1);
  expect(body.records[0].summary).toBe(record.summary);
  expect(body.records[0].labs.length).toBeGreaterThan(0);
  expect(
    await prisma.consentLog.count({
      where: { shareLinkId: link.id, event: "VIEWED", viewerId: doctor.id },
    }),
  ).toBe(1);
  await prisma.shareLink.update({
    where: { id: link.id },
    data: { expiresAt: new Date(0) },
  });
  expect((await view(req, token)).status).toBe(410);
  await prisma.shareLink.update({
    where: { id: link.id },
    data: { expiresAt: new Date(Date.now() + 60000) },
  });
  state.user = patient;
  expect(
    (await revoke(req, { params: Promise.resolve({ id: link.id }) })).status,
  ).toBe(200);
  state.user = doctor;
  expect((await view(req, token)).status).toBe(410);
  expect(
    (await prisma.consentLog.findMany({ where: { shareLinkId: link.id } }))
      .map((e) => e.event)
      .sort(),
  ).toEqual([
    "DENIED_EXPIRED",
    "DENIED_REVOKED",
    "DENIED_ROLE",
    "LINK_CREATED",
    "REVOKED",
    "VIEWED",
  ]);
  for (let i = 0; i < 30; i++) await view(req, "invalid");
  expect((await view(req, token)).status).toBe(429);
}, 30000);

test("stored upload, extraction, note and numeric lab use ciphertext", async () => {
  const target = new URL(process.env.DATABASE_URL!);
  if (
    target.hostname !== "127.0.0.1" ||
    target.port !== "55432" ||
    target.pathname !== "/sushra_regression" ||
    target.search
  )
    throw Error("Local test database required");
  const user = await prisma.user.findUniqueOrThrow({
    where: { email: "lakshmi@sushra.in" },
    include: { profile: true },
  });
  const patientId = user.profile!.id;
  const file = Buffer.from([37, 80, 68, 70, 0, 255]);
  const draft = { rows: [{ sourceLine: "synthetic extraction" }] };
  const upload = await prisma.reportUpload.create({
    data: {
      patientId,
      uploadedByUserId: user.id,
      fileName: "demo.pdf",
      mimeType: "application/pdf",
      sizeBytes: file.length,
      sha256: randomBytes(32).toString("hex"),
      status: "EXTRACTED",
      method: "PDF_TEXT",
      content: file,
      draft,
    },
  });
  try {
    const [stored] = await prisma.$queryRaw<
      { sealed: boolean }[]
    >`SELECT substring(content,1,3)=convert_to('v1:','UTF8') AND ("draft"#>>'{}') LIKE 'v1:%' AND "fileName" LIKE 'v1:%' AS sealed FROM "ReportUpload" WHERE id=${upload.id}`;
    expect(stored.sealed).toBe(true);
    const read = await prisma.reportUpload.findUniqueOrThrow({
      where: { id: upload.id },
    });
    expect(Buffer.from(read.content)).toEqual(file);
    expect(read.draft).toEqual(draft);
    const lab = await prisma.labResult.findFirstOrThrow({
      where: { encryptedValue: { not: null }, record: { patientId } },
      select: { value: true, id: true },
    });
    expect(typeof lab.value).toBe("number");
    const series = await buildTrends(patientId);
    expect(
      series.some(
        (s) =>
          s.key.startsWith("LAB|") &&
          s.points.some((p) => typeof p.value === "number"),
      ),
    ).toBe(true);
    const [raw] = await prisma.$queryRaw<
      { sealed: boolean }[]
    >`SELECT l.value IS NULL AND l."encryptedValue" LIKE 'v1:%' AND r.summary LIKE 'v1:%' AND r."detailsJson" LIKE 'v1:%' AS sealed FROM "LabResult" l JOIN "HealthRecord" r ON r.id=l."recordId" WHERE l.id=${lab.id}`;
    expect(raw.sealed).toBe(true);
  } finally {
    await prisma.reportUpload.delete({ where: { id: upload.id } });
  }
});
