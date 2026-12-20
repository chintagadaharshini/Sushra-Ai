import "server-only";
// Care tasks: access rules and persistence. Status changes go through transition() and are logged
// as CareTaskEvent rows plus an audit event (no clinical text in the audit log).
import type { Lang } from "@/lib/domain";
import { makeI18n } from "@/lib/i18n/translate";
import { prisma } from "./db";
import { ApiError } from "./http";
import { activeCareConsent, activeConsentWhere } from "./care";
import { audit } from "./audit";
import type { SessionUser } from "./session";
import type { TimelineFilter, TimelineItem } from "./health-timeline";
import { STATUS_LABEL, TASK_TYPE_LABEL, transition, type ActorRole, type Barrier, type TaskAction, type TaskStatus, type TaskType } from "@/lib/care-tasks";

export type TaskWithEvents = Awaited<ReturnType<typeof loadTask>>;
const loadTask = (id: string) => prisma.careTask.findUnique({ where: { id }, include: { events: { orderBy: { createdAt: "asc" } } } });

/** Can this user see this task? Patient: own. Professionals: active consent for the patient AND creator/assignee/any consented doctor. */
export async function canSeeTask(user: SessionUser, t: { patientId: string; createdByUserId: string; assignedToUserId: string | null }) {
  if (user.role === "PATIENT") return user.profile?.id === t.patientId;
  if (!(await activeCareConsent(user.id, t.patientId))) return false;
  return user.role === "DOCTOR" || t.assignedToUserId === user.id || t.createdByUserId === user.id;
}

export async function createTask(user: SessionUser, patientId: string, input: { type: TaskType; title: string; description: string; referralTo?: string; dueDate?: string; assignedToUserId?: string; sourceRecordId?: string }) {
  if (user.role !== "DOCTOR") throw new ApiError(403, "Only doctors create care tasks and referrals.", "FORBIDDEN");
  if (!(await activeCareConsent(user.id, patientId))) throw new ApiError(404, "Patient not found", "NOT_FOUND");
  if (input.assignedToUserId) {
    const asha = await prisma.user.findUnique({ where: { id: input.assignedToUserId }, select: { role: true } });
    if (asha?.role !== "ASHA" || !(await activeCareConsent(input.assignedToUserId, patientId)))
      throw new ApiError(400, "Assign only to an ASHA worker this patient currently shares records with.", "VALIDATION");
  }
  if (input.sourceRecordId && !(await prisma.healthRecord.findFirst({ where: { id: input.sourceRecordId, patientId }, select: { id: true } })))
    throw new ApiError(400, "The source record does not belong to this patient.", "VALIDATION");
  const task = await prisma.careTask.create({
    data: {
      patientId, createdByUserId: user.id, assignedToUserId: input.assignedToUserId, sourceRecordId: input.sourceRecordId, type: input.type,
      title: input.title, description: input.description, referralTo: input.referralTo, dueDate: input.dueDate ? new Date(`${input.dueDate}T23:59:59+05:30`) : null,
      events: { create: { actorUserId: user.id, actorRole: "DOCTOR", action: "CREATED", toStatus: "PENDING" } },
    },
  });
  await audit({ userId: user.id, action: input.type === "REFERRAL" ? "REFERRAL_CREATED" : "CARE_TASK_CREATED", entity: "CareTask", entityId: task.id });
  return task;
}

export async function updateTask(user: SessionUser, taskId: string, input: { action: TaskAction; note?: string; barrier?: Barrier }) {
  const t = await loadTask(taskId);
  if (!t || !(await canSeeTask(user, t))) throw new ApiError(404, "Task not found", "NOT_FOUND");
  const r = transition({
    action: input.action, status: t.status as TaskStatus, type: t.type as TaskType, actorRole: user.role as ActorRole,
    isCreator: t.createdByUserId === user.id, isAssignee: t.assignedToUserId === user.id, note: input.note, barrier: input.barrier,
  });
  if (!r.ok) throw new ApiError(409, r.reason, "INVALID_TRANSITION");
  const now = new Date();
  // Optimistic concurrency: only apply if nobody changed the status meanwhile.
  const updated = await prisma.careTask.updateMany({
    where: { id: t.id, status: t.status },
    data: {
      status: r.to,
      ...(input.action === "report_done" ? { patientReportedAt: now } : {}),
      ...(input.action === "report_barrier" ? { patientBarrier: input.barrier, barrierNote: input.note ?? null } : {}),
      ...(input.action === "verify" ? { verifiedAt: now, verifiedByUserId: user.id, completionEvidence: input.note } : {}),
    },
  });
  if (updated.count !== 1) throw new ApiError(409, "This task was just changed by someone else. Refresh and try again.", "CONFLICT");
  await prisma.careTaskEvent.create({ data: { taskId: t.id, actorUserId: user.id, actorRole: user.role, action: r.event, fromStatus: t.status, toStatus: r.to, note: input.note?.slice(0, 500) } });
  await audit({ userId: user.id, action: `CARE_TASK_${r.event}`, entity: "CareTask", entityId: t.id });
  return loadTask(t.id);
}

/** Tasks a user may see, optionally for one patient. */
export async function listTasks(user: SessionUser, opts: { patientId?: string; includeClosed?: boolean } = {}) {
  const open = opts.includeClosed ? {} : { status: { notIn: ["VERIFIED", "CANCELLED"] } };
  if (user.role === "PATIENT") {
    return prisma.careTask.findMany({ where: { patientId: user.profile!.id, ...open }, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], include: { events: { orderBy: { createdAt: "asc" } } } });
  }
  const consents = await prisma.consentRecord.findMany({
    where: { grantedToUserId: user.id, purpose: "CARE_ACCESS", ...activeConsentWhere(), ...(opts.patientId ? { patientId: opts.patientId } : {}) },
    select: { patientId: true },
  });
  const patientIds = [...new Set(consents.map((c) => c.patientId))];
  const mine = user.role === "DOCTOR" ? {} : { assignedToUserId: user.id }; // ASHA: only tasks assigned to them
  return prisma.careTask.findMany({
    where: { patientId: { in: patientIds }, ...mine, ...open },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    include: { events: { orderBy: { createdAt: "asc" } }, patient: { select: { id: true, fullName: true } } },
    take: 200,
  });
}

export async function tasksForTimeline(patientId: string, f: TimelineFilter, limit: number, lang: Lang = "en"): Promise<TimelineItem[]> {
  const { tr, tx } = makeI18n(lang);
  const range = f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {};
  const tasks = await prisma.careTask.findMany({ where: { patientId, ...range }, orderBy: { createdAt: "desc" }, take: limit });
  return tasks.map((t) => ({
    id: t.id, type: "CARE_TASK" as const, date: t.createdAt.toISOString(),
    title: `${tx(TASK_TYPE_LABEL[t.type as TaskType] ?? t.type)}: ${t.title}`,
    detail: `${tx(STATUS_LABEL[t.status as TaskStatus] ?? t.status)}${t.dueDate ? tr(" · due {0}", t.dueDate.toISOString().slice(0, 10)) : ""}${t.referralTo ? tr(" · to {0}", t.referralTo) : ""}`,
    source: tr("Created by doctor"),
  }));
}

/** Dashboard summary: open tasks, overdue ones, those awaiting professional confirmation, and reported barriers. */
export async function taskSummary(user: SessionUser) {
  const { isOverdue } = await import("@/lib/care-tasks");
  const tasks = await listTasks(user);
  return {
    open: tasks.filter((t) => t.status === "PENDING" || t.status === "IN_PROGRESS"),
    overdue: tasks.filter((t) => isOverdue(t)),
    awaiting: tasks.filter((t) => t.status === "PATIENT_REPORTED_DONE"),
    barriers: tasks.filter((t) => t.patientBarrier && (t.status === "PENDING" || t.status === "IN_PROGRESS")),
    all: tasks,
  };
}
