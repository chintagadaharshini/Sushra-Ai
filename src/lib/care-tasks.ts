// Care tasks and referrals: types, labels and the status state machine. Pure, shared by the API
// (authoritative) and the UI (which buttons to show).
import { z } from "zod";

export const TASK_TYPES = ["FOLLOW_UP_VISIT", "LAB_TEST", "REFERRAL", "MEDICATION_REVIEW", "HOME_VISIT", "OTHER"] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "PATIENT_REPORTED_DONE", "VERIFIED", "CANCELLED"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const BARRIERS = ["TRANSPORT", "COST", "APPOINTMENT_UNAVAILABLE", "FORGOT", "UNWELL", "OTHER"] as const;
export type Barrier = (typeof BARRIERS)[number];
export type TaskAction = "start" | "report_done" | "report_barrier" | "verify" | "reopen" | "cancel";
export type ActorRole = "PATIENT" | "DOCTOR" | "ASHA";

export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  FOLLOW_UP_VISIT: "Follow-up visit",
  LAB_TEST: "Lab test",
  REFERRAL: "Referral",
  MEDICATION_REVIEW: "Medication review",
  HOME_VISIT: "ASHA home visit",
  OTHER: "Other",
};
export const STATUS_LABEL: Record<TaskStatus, string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  PATIENT_REPORTED_DONE: "Patient says done — awaiting confirmation",
  VERIFIED: "Confirmed by care team",
  CANCELLED: "Cancelled",
};
export const BARRIER_LABEL: Record<Barrier, string> = {
  TRANSPORT: "No transport",
  COST: "Cost / money",
  APPOINTMENT_UNAVAILABLE: "Could not get an appointment",
  FORGOT: "Forgot",
  UNWELL: "Too unwell to go",
  OTHER: "Other reason",
};

export const OPEN_STATUSES: readonly TaskStatus[] = ["PENDING", "IN_PROGRESS"];
export const FINAL_STATUSES: readonly TaskStatus[] = ["VERIFIED", "CANCELLED"];

export function isOverdue(t: { status: string; dueDate: Date | string | null }, now = new Date()): boolean {
  return Boolean(t.dueDate) && OPEN_STATUSES.includes(t.status as TaskStatus) && new Date(t.dueDate!) < now;
}

export interface TransitionInput {
  action: TaskAction;
  status: TaskStatus;
  type: TaskType;
  actorRole: ActorRole;
  /** Actor created the task (doctor) */
  isCreator: boolean;
  /** Actor is the assigned ASHA worker */
  isAssignee: boolean;
  note?: string;
  barrier?: Barrier;
}

export type TransitionResult = { ok: true; to: TaskStatus; event: string } | { ok: false; reason: string };

/**
 * The only place that decides who may change a task, and how. Rules:
 * - Patients report that they did it, or why they couldn't. They can never verify.
 * - Verification needs a professional and an evidence note. A REFERRAL is verified only by a doctor
 *   (a patient saying they attended is not proof the referral was completed).
 * - Only the creating doctor cancels. Finished tasks (verified / cancelled) never change.
 */
export function transition(i: TransitionInput): TransitionResult {
  const no = (reason: string): TransitionResult => ({ ok: false, reason });
  if (FINAL_STATUSES.includes(i.status)) return no("This task is already closed.");
  const professional = i.actorRole === "DOCTOR" || (i.actorRole === "ASHA" && i.isAssignee);
  switch (i.action) {
    case "start":
      if (!professional) return no("Only the care team can mark a task as in progress.");
      if (i.status !== "PENDING") return no("Only a pending task can be started.");
      return { ok: true, to: "IN_PROGRESS", event: "STARTED" };
    case "report_done":
      if (i.actorRole !== "PATIENT") return no("Only the patient reports their own completion.");
      if (!OPEN_STATUSES.includes(i.status)) return no("This task is not open.");
      return { ok: true, to: "PATIENT_REPORTED_DONE", event: "PATIENT_REPORTED_DONE" };
    case "report_barrier":
      if (i.actorRole !== "PATIENT" && !professional) return no("Not allowed.");
      if (!i.barrier) return no("Choose what is stopping it.");
      if (!OPEN_STATUSES.includes(i.status) && i.status !== "PATIENT_REPORTED_DONE") return no("This task is not open.");
      return { ok: true, to: i.status === "PATIENT_REPORTED_DONE" ? "IN_PROGRESS" : i.status, event: "BARRIER_REPORTED" };
    case "verify":
      if (!professional) return no("Only the care team can confirm completion.");
      if (i.type === "REFERRAL" && i.actorRole !== "DOCTOR") return no("A referral can only be confirmed by a doctor.");
      if ((i.note ?? "").trim().length < 5) return no("Add a short note on how completion was confirmed.");
      return { ok: true, to: "VERIFIED", event: "VERIFIED" };
    case "reopen":
      if (!professional) return no("Only the care team can reopen a task.");
      if (i.status !== "PATIENT_REPORTED_DONE") return no("Only a task the patient marked done can be reopened.");
      return { ok: true, to: "IN_PROGRESS", event: "REOPENED" };
    case "cancel":
      if (i.actorRole !== "DOCTOR" || !i.isCreator) return no("Only the doctor who created the task can cancel it.");
      return { ok: true, to: "CANCELLED", event: "CANCELLED" };
  }
}

/** Which actions to offer in the UI (the server re-checks everything). */
export function allowedActions(t: Omit<TransitionInput, "action" | "note" | "barrier">): TaskAction[] {
  const all: TaskAction[] = ["start", "report_done", "report_barrier", "verify", "reopen", "cancel"];
  return all.filter((action) => transition({ ...t, action, note: "xxxxx", barrier: "OTHER" }).ok);
}

const today = () => new Date(new Date().toISOString().slice(0, 10));

export const createTaskSchema = z
  .object({
    type: z.enum(TASK_TYPES),
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().min(3).max(1000),
    referralTo: z.string().trim().max(160).optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => new Date(d) >= today(), "Due date cannot be in the past").optional(),
    assignedToUserId: z.string().min(1).max(64).optional(),
    sourceRecordId: z.string().min(1).max(64).optional(),
  })
  .strict()
  .refine((t) => t.type !== "REFERRAL" || Boolean(t.referralTo), { message: "Say where the patient is referred to", path: ["referralTo"] });

export const updateTaskSchema = z
  .object({
    action: z.enum(["start", "report_done", "report_barrier", "verify", "reopen", "cancel"]),
    note: z.string().trim().max(500).optional(),
    barrier: z.enum(BARRIERS).optional(),
  })
  .strict();
