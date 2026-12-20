"use client";
import { useI18n } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n/messages";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardList, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ReadAloud } from "@/components/app/read-aloud";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { allowedActions, BARRIER_LABEL, BARRIERS, isOverdue, STATUS_LABEL, TASK_TYPE_LABEL, type ActorRole, type Barrier, type TaskAction, type TaskStatus, type TaskType } from "@/lib/care-tasks";
import { formatDate } from "@/lib/domain";
import { cn } from "@/lib/utils";

export interface TaskDTO {
  id: string; patientId: string; type: TaskType; title: string; description: string; referralTo: string | null; dueDate: string | null; status: TaskStatus;
  createdByUserId: string; assignedToUserId: string | null; patientBarrier: Barrier | null; barrierNote: string | null; completionEvidence: string | null;
  patient?: { id: string; fullName: string };
}

const ACTION_LABEL: Record<TaskAction, string> = {
  start: msg("Mark in progress"), report_done: msg("I've done this"), report_barrier: msg("Something is stopping me"), verify: msg("Confirm completed"), reopen: msg("Not done — reopen"), cancel: msg("Cancel task"),
};

/** Lists care tasks from `src` and offers only the actions the state machine allows for this viewer. */
export function TaskList({ src, viewer, emptyText, showPatient = false, refreshKey = 0 }: { src: string; viewer: { id: string; role: ActorRole }; emptyText: string; showPatient?: boolean; refreshKey?: number }) {
  const { tr, tx, uiLang } = useI18n();
  const [tasks, setTasks] = useState<TaskDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; action: TaskAction } | null>(null);
  const [note, setNote] = useState("");
  const [barrier, setBarrier] = useState<Barrier>("TRANSPORT");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ id: string; text: string; tone: "ok" | "err" } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(src, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setTasks(((await r.json()) as { tasks: TaskDTO[] }).tasks);
      setError(null);
    } catch {
      setError(tr("Couldn't load care tasks."));
    }
  }, [src]);
  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function act(t: TaskDTO, action: TaskAction) {
    const needsForm = action === "verify" || action === "report_barrier";
    if (needsForm && open?.id !== t.id) {
      setOpen({ id: t.id, action });
      setNote("");
      return;
    }
    setBusy(true);
    setFlash(null);
    try {
      const r = await fetch(`/api/tasks/${t.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...(note.trim() ? { note: note.trim() } : {}), ...(action === "report_barrier" ? { barrier } : {}) }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(d.error ?? tr("Could not update the task."));
      setOpen(null);
      setFlash({ id: t.id, text: action === "report_done" ? tr("Thank you. Your care team will confirm it.") : tr("Updated."), tone: "ok" });
      await load();
    } catch (e) {
      setFlash({ id: t.id, text: (e as Error).message, tone: "err" });
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert" className="text-sm text-bad">{tx(error)}</p>;
  if (!tasks) return <p className="flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="size-4 animate-spin" aria-hidden />{tr("Loading tasks…")}</p>;
  if (tasks.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;

  return (
    <ul className="space-y-3" data-testid="task-list">
      {tasks.map((t) => {
        const overdue = isOverdue(t);
        const actions = allowedActions({ status: t.status, type: t.type, actorRole: viewer.role, isCreator: t.createdByUserId === viewer.id, isAssignee: t.assignedToUserId === viewer.id });
        return (
          <li key={t.id} className={cn("rounded-2xl border bg-white p-4", overdue ? "border-amber-300" : "border-line")} data-testid="task" data-status={t.status}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wide text-muted"><ClipboardList className="mr-1 inline size-3.5" aria-hidden />{tx(TASK_TYPE_LABEL[t.type])}{showPatient && t.patient ? <> · <Link className="underline" href={`/patients/${t.patient.id}`}>{t.patient.fullName}</Link></> : null}</p>
                <p className="text-[1.02rem] font-semibold">{t.title}</p>
                <p className="text-sm text-ink-soft">{t.description}</p>
                {t.referralTo && <p className="text-sm"><b>{tr("Referred to:")}</b> {t.referralTo}</p>}
              </div>
              <div className="flex flex-col items-end gap-1">
                <Badge tone={t.status === "VERIFIED" ? "brand" : t.status === "PATIENT_REPORTED_DONE" ? "neutral" : overdue ? "warn" : "neutral"} data-testid="task-status">{tx(STATUS_LABEL[t.status])}</Badge>
                {t.dueDate && <span className={cn("text-xs", overdue ? "font-bold text-warn" : "text-muted")}>{overdue ? tr("Overdue · {0}", formatDate(t.dueDate, uiLang)) : tr("Due {0}", formatDate(t.dueDate, uiLang))}</span>}
              </div>
            </div>
            {t.patientBarrier && t.status !== "VERIFIED" && <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-warn"><AlertTriangle className="size-4" aria-hidden />{tr("Barrier:")} {tx(BARRIER_LABEL[t.patientBarrier])}{t.barrierNote ? ` — ${t.barrierNote}` : ""}</p>}
            {t.completionEvidence && <p className="mt-2 flex items-center gap-1.5 text-sm text-brand-800"><CheckCircle2 className="size-4" aria-hidden />{t.completionEvidence}</p>}
            {open?.id === t.id && (
              <div className="mt-3 space-y-2 rounded-xl bg-cream p-3">
                {open.action === "report_barrier" && (
                  <div><Label htmlFor={`b-${t.id}`}>{tr("What is stopping it?")}</Label><Select id={`b-${t.id}`} value={barrier} onChange={(e) => setBarrier(e.target.value as Barrier)}>{BARRIERS.map((b) => <option key={b} value={b}>{tx(BARRIER_LABEL[b])}</option>)}</Select></div>
                )}
                <div>
                  <Label htmlFor={`n-${t.id}`}>{open.action === "verify" ? tr("How was completion confirmed? (required)") : tr("Note (optional)")}</Label>
                  <Input id={`n-${t.id}`} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void act(t, open.action)}>{busy && <Loader2 className="animate-spin" />}{tr("Save")}</Button>
                  <Button size="sm" variant="soft" onClick={() => setOpen(null)}>{tr("Close")}</Button>
                </div>
              </div>
            )}
            {actions.length > 0 && open?.id !== t.id && (
              <div className="mt-3 flex flex-wrap gap-2">
                {actions.map((a) => (
                  <Button key={a} size="sm" variant={a === "verify" || a === "report_done" ? "primary" : a === "cancel" ? "danger" : "soft"} disabled={busy} onClick={() => void act(t, a)}>{tx(ACTION_LABEL[a])}</Button>
                ))}
              </div>
            )}
            {flash?.id === t.id && <p role={flash.tone === "err" ? "alert" : "status"} className={cn("mt-2 text-sm", flash.tone === "err" ? "text-bad" : "text-brand-800")}>{tx(flash.text)}</p>}
            {flash?.id === t.id && flash.tone === "ok" && <ReadAloud text={tx(flash.text)} auto className="mt-2" />}
          </li>
        );
      })}
    </ul>
  );
}
