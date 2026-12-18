import { json, withAuth } from "@/server/http";
import { buildTimeline, TIMELINE_TYPES, type TimelineType } from "@/server/health-timeline";
import { parseDate, resolvePatientParam } from "@/server/patient-access";

export const GET = withAuth(async (req, user) => {
  const sp = new URL(req.url).searchParams;
  const patientId = await resolvePatientParam(user, sp.get("patientId"));
  const types = (sp.get("types") ?? "").split(",").filter((t): t is TimelineType => (TIMELINE_TYPES as readonly string[]).includes(t));
  const href = user.role === "PATIENT" ? undefined : (id: string) => `/patients/${patientId}/records/${id}`;
  const items = await buildTimeline(patientId, { types, from: parseDate(sp.get("from")), to: parseDate(sp.get("to"), true), limit: Number(sp.get("limit")) || 200 }, href);
  return json({ items });
});
