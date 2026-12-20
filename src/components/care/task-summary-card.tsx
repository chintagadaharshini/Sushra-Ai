import { getI18n } from "@/lib/i18n/server";
import Link from "next/link";
import { AlertTriangle, ClipboardList } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BARRIER_LABEL, isOverdue, STATUS_LABEL, TASK_TYPE_LABEL, type Barrier, type TaskStatus, type TaskType } from "@/lib/care-tasks";
import { formatDate } from "@/lib/domain";

type T = { id: string; type: string; title: string; status: string; dueDate: Date | null; patientBarrier: string | null; patient?: { id: string; fullName: string } };

/** Server-rendered list of care tasks for dashboards (overdue first). */
export async function TaskSummaryCard({ title, tasks, empty, href, linkLabel, patientLinks = false, testId }: { title: string; tasks: T[]; empty: string; href: string; linkLabel: string; patientLinks?: boolean; testId?: string }) {
  const { tr, tx, uiLang } = await getI18n();
  const sorted = [...tasks].sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || +(a.dueDate ?? 8e15) - +(b.dueDate ?? 8e15)).slice(0, 6);
  return (
    <Card data-testid={testId}>
      <CardHeader><CardTitle>{title}</CardTitle><Link href={href} className="text-sm font-semibold text-brand-700 hover:underline">{linkLabel}</Link></CardHeader>
      <CardContent className="space-y-2">
        {sorted.length === 0 && <p className="text-sm text-muted">{empty}</p>}
        {sorted.map((t) => {
          const overdue = isOverdue(t);
          const body = (
            <>
              <ClipboardList className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
              <span className="min-w-0 flex-1 max-sm:basis-[75%]">
                <span className="block font-semibold">{t.title}</span>
                <span className="block text-xs text-muted">{tx(TASK_TYPE_LABEL[t.type as TaskType]) ?? t.type}{patientLinks && t.patient ? ` · ${t.patient.fullName}` : ""}{t.dueDate ? tr(" · due {0}", formatDate(t.dueDate, uiLang)) : ""}</span>
                {t.patientBarrier && <span className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-warn"><AlertTriangle className="size-3.5" aria-hidden />{tx(BARRIER_LABEL[t.patientBarrier as Barrier])}</span>}
              </span>
              <Badge tone={overdue ? "warn" : "neutral"}>{overdue ? tr("Overdue") : tx(STATUS_LABEL[t.status as TaskStatus])}</Badge>
            </>
          );
          const link = patientLinks && t.patient ? `/patients/${t.patient.id}` : href;
          return <Link key={t.id} href={link} className="flex items-start gap-3 rounded-xl border border-line px-3 max-sm:flex-wrap max-sm:gap-y-1.5 py-2.5 hover:border-brand-300">{body}</Link>;
        })}
      </CardContent>
    </Card>
  );
}
