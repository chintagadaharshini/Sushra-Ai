import { ApiError, json, withPatient } from "@/server/http";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";

/** Discards an unconfirmed upload: the file content is removed, nothing was saved as a record. */
export const POST = withPatient<{ params: Promise<{ id: string }> }>(async (_req, user, { params }) => {
  const { id } = await params;
  const r = await prisma.reportUpload.updateMany({ where: { id, patientId: user.profile.id, status: { in: ["EXTRACTED", "NO_TEXT"] } }, data: { status: "DISCARDED", content: Buffer.alloc(0), draft: undefined } });
  if (r.count !== 1) throw new ApiError(404, "Upload not found or already saved", "NOT_FOUND");
  await audit({ userId: user.id, action: "REPORT_UPLOAD_DISCARDED", entity: "ReportUpload", entityId: id });
  return json({ ok: true });
});
