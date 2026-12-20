import "server-only";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { rangeStatus } from "@/lib/domain";
import { prisma } from "./db";
import { ApiError, json, readRequestJson } from "./http";
import { displayNameOf, getSessionUser } from "./session";
import { clientIp, hit } from "./rate-limit";

export const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export const demoMinute = () => process.env.SHARE_DEMO_MINUTE === "true";
const input = z
  .object({
    recordIds: z.array(z.string().min(1).max(100)).min(1).max(50),
    minutes: z
      .number()
      .int()
      .refine((n) => [15, 60, 1440].includes(n) || (n === 1 && demoMinute())),
  })
  .strict();

export function requireScreen(req: Request) {
  if (req.headers.get("x-sv-channel") === "VOICE" || req.headers.get("sec-fetch-site") === "cross-site")
    throw new ApiError(403, "Manage sharing on screen.");
}
export async function createLink(req: Request, patientId: string, createdById: string) {
  requireScreen(req);
  const { recordIds, minutes } = input.parse(await readRequestJson(req));
  const base = new URL(process.env.APP_BASE_URL || "http://localhost:3000");
  // Plain http is for development, or for a production build someone runs on their own computer on purpose.
  const ownComputer = Boolean(process.env.APP_BASE_URL) && ["localhost", "127.0.0.1"].includes(base.hostname);
  if (base.protocol !== "https:" && (base.protocol !== "http:" || (process.env.NODE_ENV === "production" && !ownComputer)))
    throw new ApiError(503, "Configure an HTTPS APP_BASE_URL.");
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + minutes * 60000);
  const count = await prisma.healthRecord.count({ where: { patientId, id: { in: recordIds } } });
  if (count !== recordIds.length) throw new ApiError(403, "Select your own records only.");
  const link = await prisma.shareLink.create({
    data: {
      patientId,
      createdById,
      tokenHash: digest(token),
      recordIds,
      expiresAt,
      logs: {
        create: { patientId, recordIds, event: "LINK_CREATED", viewerId: createdById, viewerRole: "PATIENT" },
      },
    },
    select: { id: true, expiresAt: true },
  });
  // Fragments never reach ordinary HTTP request logs.
  return json({ ...link, url: base.origin + "/share#" + token }, 201);
}

export async function listLinks(patientId: string) {
  const [records, links, events] = await Promise.all([
    prisma.healthRecord.findMany({
      where: { patientId },
      select: { id: true, title: true, recordDate: true },
      orderBy: { recordDate: "desc" },
    }),
    prisma.shareLink.findMany({
      where: { patientId },
      select: { id: true, recordIds: true, expiresAt: true, revokedAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.consentLog.findMany({
      where: { patientId },
      select: { id: true, at: true, event: true, viewerName: true, recordIds: true },
      orderBy: { at: "desc" },
      take: 100,
    }),
  ]);
  const now = new Date();
  return json({
    records,
    events,
    demo: demoMinute(),
    links: links.map((l) => ({
      ...l,
      status: l.revokedAt ? "revoked" : l.expiresAt <= now ? "expired" : "active",
    })),
  });
}

export async function revokeLink(id: string, patientId: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    const changed = await tx.shareLink.updateMany({
      where: { id, patientId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const link = await tx.shareLink.findFirst({ where: { id, patientId }, select: { recordIds: true } });
    if (!link) throw new ApiError(404, "Invalid link.");
    if (changed.count)
      await tx.consentLog.create({
        data: {
          patientId,
          shareLinkId: id,
          recordIds: link.recordIds,
          event: "REVOKED",
          viewerId: userId,
          viewerRole: "PATIENT",
        },
      });
  });
  return json({ revoked: true });
}

export async function view(req: Request, token: string) {
  try {
    const user = await getSessionUser();
    const bucket = hit("shareView", user ? "user:" + user.id : "ip:" + clientIp(req));
    if (!bucket.ok)
      return json(
        { error: "Too many requests." },
        { status: 429, headers: { "Retry-After": String(bucket.retryAfter) } },
      );
    const viewer = {
      viewerId: user?.id,
      viewerRole: user?.role,
      viewerName: user ? displayNameOf(user) : null,
    };
    if (req.headers.get("sec-fetch-site") === "cross-site")
      return json({ error: "Open this link in Sushra." }, 403);
    const tokenHash = digest(token);
    return await prisma.$transaction(async (tx) => {
      // Serialize an authorization decision and its audit event with revocation.
      await tx.$queryRaw`SELECT id FROM "ShareLink" WHERE "tokenHash" = ${tokenHash} FOR SHARE`;
      const link = await tx.shareLink.findUnique({ where: { tokenHash } });
      const log = (event: string) =>
        tx.consentLog.create({
          data: {
            event,
            ...viewer,
            patientId: link?.patientId,
            shareLinkId: link?.id,
            recordIds: link?.recordIds ?? [],
          },
        });
      if (!link) {
        await log("DENIED_INVALID");
        return json({ error: "Invalid link." }, 404);
      }
      if (user?.role !== "DOCTOR") {
        await log("DENIED_ROLE");
        return json({ error: "Sign in as a doctor.", login: !user }, 403);
      }
      if (link.revokedAt || link.expiresAt.getTime() <= Date.now()) {
        await log(link.revokedAt ? "DENIED_REVOKED" : "DENIED_EXPIRED");
        return json(
          { error: link.revokedAt ? "The patient has revoked access." : "This link has expired." },
          410,
        );
      }
      const rows = await tx.healthRecord.findMany({
        where: { patientId: link.patientId, id: { in: link.recordIds } },
        select: {
          title: true,
          recordDate: true,
          summary: true,
          detailsJson: true,
          patient: { select: { fullName: true } },
          labResults: { orderBy: { sortOrder: "asc" } },
        },
      });
      if (!rows.length || rows.length !== link.recordIds.length) {
        await log("DENIED_INVALID");
        return json({ error: "Invalid link." }, 404);
      }
      const records = rows.map((r) => ({
        title: r.title,
        date: r.recordDate,
        summary: r.summary,
        details: JSON.parse(r.detailsJson, (k, v) =>
          ["uploadId", "fileName", "explain"].includes(k) ? undefined : v,
        ),
        labs: r.labResults.map((l) => ({
          name: l.testName,
          value: l.value ?? l.valueText,
          unit: l.unit,
          flag: rangeStatus(l),
        })),
      }));
      await log("VIEWED");
      return json({ patient: rows[0].patient.fullName, expiresAt: link.expiresAt, records });
    });
  } catch {
    return json({ error: "Unable to open this link. Please retry." }, 500);
  }
}
