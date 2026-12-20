import { getI18n } from "@/lib/i18n/server";
import { prisma } from "@/server/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AuditLogTable } from "@/components/admin/audit-log-table";
import { ROLE_LABEL, type AccountRole } from "@/lib/domain";

export async function generateMetadata() {
  const { tr } = await getI18n();
  return { title: tr("Administrator") };
}
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { tr, tx } = await getI18n();
  const since = new Date(Date.now() - 864e5);
  const [events, denied, failed, users] = await Promise.all([
    prisma.auditEvent.count({ where: { createdAt: { gte: since } } }),
    prisma.auditEvent.count({ where: { createdAt: { gte: since }, outcome: "DENIED" } }),
    prisma.auditEvent.count({ where: { createdAt: { gte: since }, action: "SIGN_IN_FAILED" } }),
    prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
  ]);
  const stat = (label: string, value: number) => (
    <Card><CardContent className="p-4"><p className="text-2xl font-extrabold">{value}</p><p className="text-sm text-muted">{label}</p></CardContent></Card>
  );
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">{tr("Administrator console")}</h1>
        <p className="text-muted">{tr("Audit trail and account overview. Admins cannot open patient records.")}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stat(tr("Events, last 24 h"), events)}
        {stat(tr("Blocked requests, last 24 h"), denied)}
        {stat(tr("Failed sign-ins, last 24 h"), failed)}
        <Card><CardContent className="p-4 text-sm">
          {users.map((u) => <p key={u.role}><b>{u._count._all}</b> {tx(ROLE_LABEL[u.role as AccountRole]) ?? u.role}</p>)}
        </CardContent></Card>
      </div>
      <Card>
        <CardHeader><CardTitle>{tr("Audit log")}</CardTitle></CardHeader>
        <CardContent><AuditLogTable /></CardContent>
      </Card>
    </div>
  );
}
