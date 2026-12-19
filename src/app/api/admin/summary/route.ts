import { json, withAdmin } from "@/server/http";
import { prisma } from "@/server/db";

/** Counts only: no names, no clinical data. */
export const GET = withAdmin(async () => {
  const since = new Date(Date.now() - 864e5);
  const [events, denied, signIns, failedSignIns, users] = await Promise.all([
    prisma.auditEvent.count({ where: { createdAt: { gte: since } } }),
    prisma.auditEvent.count({ where: { createdAt: { gte: since }, outcome: "DENIED" } }),
    prisma.auditEvent.count({ where: { createdAt: { gte: since }, action: "SIGN_IN", outcome: "SUCCESS" } }),
    prisma.auditEvent.count({ where: { createdAt: { gte: since }, action: "SIGN_IN_FAILED" } }),
    prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
  ]);
  return json({ last24h: { events, denied, signIns, failedSignIns }, usersByRole: Object.fromEntries(users.map((u) => [u.role, u._count._all])) });
});
