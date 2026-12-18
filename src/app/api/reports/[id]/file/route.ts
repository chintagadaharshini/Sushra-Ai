import { prisma } from "@/server/db";
import { ApiError, withAuth } from "@/server/http";
import { canViewPatient } from "@/server/care";
import { audit } from "@/server/audit";

/** The original uploaded file (evidence for the values). Owner or a care-team member with active consent. */
export const GET = withAuth<{ params: Promise<{ id: string }> }>(async (_req, user, { params }) => {
  const { id } = await params;
  const up = await prisma.reportUpload.findUnique({ where: { id }, select: { patientId: true, content: true, mimeType: true, fileName: true } });
  if (!up || !(await canViewPatient(user, up.patientId))) throw new ApiError(404, "Not found", "NOT_FOUND");
  await audit({ userId: user.id, action: "REPORT_FILE_VIEWED", entity: "ReportUpload", entityId: id });
  return new Response(new Uint8Array(up.content), {
    headers: {
      "content-type": up.mimeType, // sniffed at upload: only PDF/PNG/JPEG are ever stored
      "content-disposition": `inline; filename="${up.fileName.replace(/"/g, "")}"`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      "cache-control": "private, no-store",
    },
  });
});
