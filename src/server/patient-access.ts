import "server-only";
import { ApiError } from "./http";
import { canViewPatient } from "./care";
import type { SessionUser } from "./session";

/** Resolves which patient a timeline/trend request is for, enforcing ownership or active consent. */
export async function resolvePatientParam(user: SessionUser, requested: string | null): Promise<string> {
  if (user.role === "PATIENT") {
    if (requested && requested !== user.profile?.id) throw new ApiError(404, "Patient not found", "NOT_FOUND");
    return user.profile!.id;
  }
  if (!requested) throw new ApiError(400, "patientId is required", "VALIDATION");
  if (!(await canViewPatient(user, requested))) throw new ApiError(404, "Patient not found", "NOT_FOUND"); // no existence oracle
  return requested;
}

export function parseDate(v: string | null, endOfDay = false): Date | undefined {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T${endOfDay ? "23:59:59.999" : "00:00:00"}+05:30`);
  return Number.isNaN(+d) ? undefined : d;
}
