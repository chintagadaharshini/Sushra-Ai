"use client";
import { useI18n } from "@/lib/i18n/client";
import { useState } from "react";
import { ClipboardPlus, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { TASK_TYPE_LABEL, TASK_TYPES, type TaskType } from "@/lib/care-tasks";
import { TaskList } from "./task-list";

/** Care-plan section on a care-team member's patient page: doctors create tasks/referrals; both see them. */
export function PatientCarePlan({ patientId, viewer, ashaOptions, recordOptions }: {
  patientId: string; viewer: { id: string; role: "DOCTOR" | "ASHA" };
  ashaOptions: { userId: string; name: string }[]; recordOptions: { id: string; label: string }[];
}) {
  const { tr, tx } = useI18n();
  const [refresh, setRefresh] = useState(0);
  const [type, setType] = useState<TaskType>("FOLLOW_UP_VISIT");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [referralTo, setReferralTo] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [assignee, setAssignee] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const body = { type, title, description, ...(type === "REFERRAL" ? { referralTo } : {}), ...(dueDate ? { dueDate } : {}), ...(assignee ? { assignedToUserId: assignee } : {}), ...(source ? { sourceRecordId: source } : {}) };
      const r = await fetch(`/api/care/patients/${patientId}/tasks`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; issues?: { message: string }[] };
      if (!r.ok) throw new Error(d.issues?.[0]?.message ?? d.error ?? tr("Could not create the task."));
      setTitle(""); setDescription(""); setReferralTo(""); setDueDate("");
      setMsg({ ok: true, text: type === "REFERRAL" ? tr("Referral created. The patient sees it in their care plan.") : tr("Task created. The patient sees it in their care plan.") });
      setRefresh((n) => n + 1);
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>{tr("Care plan · follow-ups & referrals")}</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <TaskList src={`/api/care/patients/${patientId}/tasks?all=1`} viewer={viewer} emptyText={viewer.role === "ASHA" ? tr("No tasks are assigned to you for this patient.") : tr("No care tasks yet.")} refreshKey={refresh} />
        {viewer.role === "DOCTOR" && (
          <form onSubmit={submit} className="space-y-3 rounded-2xl border border-dashed border-line p-4" aria-label={tr("New care task")}>
            <p className="flex items-center gap-2 font-semibold"><ClipboardPlus className="size-4" aria-hidden />{tr("New follow-up task or referral")}</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label htmlFor="ct-type">{tr("Type")}</Label><Select id="ct-type" value={type} onChange={(e) => setType(e.target.value as TaskType)}>{TASK_TYPES.map((t) => <option key={t} value={t}>{tx(TASK_TYPE_LABEL[t])}</option>)}</Select></div>
              <div><Label htmlFor="ct-due">{tr("Due date")}</Label><Input id="ct-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>
            </div>
            <div><Label htmlFor="ct-title">{tr("Title")}</Label><Input id="ct-title" required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("e.g. Repeat CBC after iron course")} /></div>
            <div><Label htmlFor="ct-desc">{tr("Instructions for the patient")}</Label><Input id="ct-desc" required minLength={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
            {type === "REFERRAL" && <div><Label htmlFor="ct-ref">{tr("Referred to (department / facility)")}</Label><Input id="ct-ref" required maxLength={160} value={referralTo} onChange={(e) => setReferralTo(e.target.value)} /></div>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label htmlFor="ct-asha">{tr("Assign follow-up to ASHA worker")}</Label><Select id="ct-asha" value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">{tr("Not assigned")}</option>{ashaOptions.map((a) => <option key={a.userId} value={a.userId}>{a.name}</option>)}</Select>{ashaOptions.length === 0 && <p className="mt-1 text-xs text-muted">{tr("The patient shares records with no ASHA worker.")}</p>}</div>
              <div><Label htmlFor="ct-src">{tr("Based on record")}</Label><Select id="ct-src" value={source} onChange={(e) => setSource(e.target.value)}><option value="">—</option>{recordOptions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></div>
            </div>
            {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm text-brand-800" : "text-sm text-bad"}>{tx(msg.text)}</p>}
            <Button type="submit" variant="brand" disabled={busy}>{busy && <Loader2 className="animate-spin" />}{tr("Create task")}</Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
