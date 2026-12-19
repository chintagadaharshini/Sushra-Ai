import { z } from "zod";
import { json, withAdmin } from "@/server/http";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";

const query = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().max(40).optional(),
    action: z.string().regex(/^[A-Z0-9_:]{2,60}$/).optional(),
    outcome: z.enum(["SUCCESS", "DENIED", "FAILED"]).optional(),
    role: z.enum(["PATIENT", "DOCTOR", "ASHA", "ADMIN"]).optional(),
  })
  .strict();

/** Admin-only audit trail: who (name + role), what, when, outcome. No emails, passwords, record contents or health values. */
export const GET = withAdmin(async (req, user) => {
  const q = query.parse(Object.fromEntries(new URL(req.url).searchParams));
  const events = await prisma.auditEvent.findMany({
    where: { ...(q.action && { action: q.action }), ...(q.outcome && { outcome: q.outcome }), ...(q.role && { user: { role: q.role } }) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: q.limit + 1,
    ...(q.cursor && { cursor: { id: q.cursor }, skip: 1 }),
    select: { id: true, action: true, entity: true, channel: true, outcome: true, createdAt: true, user: { select: { displayName: true, role: true } } },
  });
  const page = events.slice(0, q.limit);
  if (!q.cursor) await audit({ userId: user.id, action: "AUDIT_LOG_VIEWED", entity: "audit-log" });
  return json({
    events: page.map((e) => ({ id: e.id, time: e.createdAt, user: e.user.displayName, role: e.user.role, action: e.action, entity: e.entity, channel: e.channel, outcome: e.outcome })),
    nextCursor: events.length > q.limit ? page[page.length - 1].id : null,
  });
});
