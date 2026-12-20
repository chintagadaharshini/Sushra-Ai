import { getI18n } from "@/lib/i18n/server";
import Link from "next/link";
import { BellRing } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TryCommand } from "@/components/app/try-command";
import { formatReminderWhen, type ReminderDTO } from "@/lib/reminders";
import { ReminderDoneButton } from "./reminder-done-button";

/** Pending reminders, overdue first. Shown in the app only (no SMS / push). */
export async function RemindersCard({ reminders, tryCmd }: { reminders: ReminderDTO[]; tryCmd?: string }) {
  const { tr, uiLang } = await getI18n();
  const sorted = [...reminders].sort((a, b) => Number(b.overdue) - Number(a.overdue) || +new Date(a.dueAt) - +new Date(b.dueAt)).slice(0, 8);
  return (
    <Card data-testid="reminders-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><BellRing className="size-5 text-brand-600" aria-hidden />{tr("Reminders")}</CardTitle>
        <span className="text-sm text-muted">{tr("{0} overdue", reminders.filter((r) => r.overdue).length)}</span>
      </CardHeader>
      <CardContent className="space-y-2">
        {sorted.length === 0 && <p className="text-sm text-muted">{tr("No pending reminders.")}</p>}
        {sorted.map((r) => (
          <div key={r.id} data-testid="reminder-row" className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{r.title}</span>
              <span className="block text-xs text-muted">
                {formatReminderWhen(r.dueAt, uiLang)}
                {r.patient && <> · <Link href={`/patients/${r.patient.id}`} className="font-semibold text-brand-700 hover:underline">{r.patient.name}</Link></>}
              </span>
            </span>
            <Badge tone={r.overdue ? "warn" : "neutral"}>{r.overdue ? tr("Overdue") : tr("Pending")}</Badge>
            <ReminderDoneButton id={r.id} title={r.title} />
          </div>
        ))}
        {tryCmd && <div className="pt-1"><TryCommand cmd={tryCmd} /></div>}
      </CardContent>
    </Card>
  );
}
