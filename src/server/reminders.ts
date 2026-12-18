import "server-only";
// Reminders belong to the signed-in user. A reminder may name a patient only while the user may
// see that patient (own profile, or an active CARE_ACCESS consent) — same rule as every record.
import { prisma } from "./db";
import { ApiError } from "./http";
import { canViewPatient } from "./care";
import type { SessionUser } from "./session";
import type { ReminderDTO, ReminderStatus } from "@/lib/reminders";

type Row = { id: string; title: string; dueAt: Date; status: string; patient: { id: string; fullName: string } | null };

export function toReminderDTO(r: Row, now = new Date()): ReminderDTO {
  return {
    id: r.id,
    title: r.title,
    dueAt: r.dueAt.toISOString(),
    status: r.status as ReminderStatus,
    overdue: r.status === "PENDING" && r.dueAt < now,
    patient: r.patient ? { id: r.patient.id, name: r.patient.fullName } : null,
  };
}

const include = { patient: { select: { id: true, fullName: true } } } as const;

/** Pending reminders (overdue first, then soonest). Patient names are hidden once access has ended. */
export async function listReminders(user: SessionUser, opts: { status?: ReminderStatus; take?: number } = {}): Promise<ReminderDTO[]> {
  const rows = await prisma.reminder.findMany({
    where: { ownerUserId: user.id, status: opts.status ?? "PENDING" },
    orderBy: { dueAt: "asc" },
    take: Math.min(opts.take ?? 50, 100),
    include,
  });
  const visible = new Map<string, boolean>();
  for (const id of new Set(rows.flatMap((r) => (r.patientId ? [r.patientId] : [])))) visible.set(id, await canViewPatient(user, id));
  return rows.map((r) => toReminderDTO({ ...r, patient: r.patient && visible.get(r.patient.id) ? r.patient : null }));
}

export async function getReminder(user: SessionUser, id: string): Promise<ReminderDTO> {
  const r = await prisma.reminder.findFirst({ where: { id, ownerUserId: user.id }, include });
  if (!r) throw new ApiError(404, "Reminder not found", "NOT_FOUND");
  return toReminderDTO(r);
}

export async function createReminder(user: SessionUser, input: { title: string; dueAt: string; patientId?: string }, channel: "UI" | "VOICE"): Promise<ReminderDTO> {
  if (input.patientId && !(await canViewPatient(user, input.patientId))) throw new ApiError(404, "Patient not found", "NOT_FOUND"); // no existence oracle
  const r = await prisma.reminder.create({ data: { ownerUserId: user.id, patientId: input.patientId ?? null, title: input.title, dueAt: new Date(input.dueAt), channel }, include });
  return toReminderDTO(r);
}

export async function setReminderStatus(user: SessionUser, id: string, status: ReminderStatus): Promise<ReminderDTO> {
  const owned = await prisma.reminder.findFirst({ where: { id, ownerUserId: user.id }, select: { id: true } });
  if (!owned) throw new ApiError(404, "Reminder not found", "NOT_FOUND");
  const r = await prisma.reminder.update({ where: { id }, data: { status, completedAt: status === "DONE" ? new Date() : null }, include });
  return toReminderDTO(r);
}
