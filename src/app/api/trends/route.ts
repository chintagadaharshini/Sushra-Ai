import { json, withAuth } from "@/server/http";
import { langParam } from "@/lib/domain";
import { buildTrends } from "@/server/health-timeline";
import { parseDate, resolvePatientParam } from "@/server/patient-access";

export const GET = withAuth(async (req, user) => {
  const sp = new URL(req.url).searchParams;
  const patientId = await resolvePatientParam(user, sp.get("patientId"));
  const href = user.role === "PATIENT" ? undefined : (id: string) => `/patients/${patientId}/records/${id}`;
  const series = await buildTrends(patientId, { from: parseDate(sp.get("from")), to: parseDate(sp.get("to"), true), kinds: (sp.get("kinds") ?? "").split(",").filter(Boolean) }, href, langParam(sp.get("lang")));
  return json({ series });
});
