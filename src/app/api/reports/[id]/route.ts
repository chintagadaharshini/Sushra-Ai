import { ApiError, json, withPatient } from "@/server/http";
import { prisma } from "@/server/db";

export const GET = withPatient<{ params: Promise<{ id: string }> }>(async (_req, user, { params }) => {
  const { id } = await params;
  const up = await prisma.reportUpload.findFirst({ where: { id, patientId: user.profile.id }, select: { id: true, fileName: true, mimeType: true, status: true, method: true, ocrConfidence: true, draft: true, recordId: true, createdAt: true } });
  if (!up) throw new ApiError(404, "Upload not found", "NOT_FOUND");
  return json({ upload: up });
});
