import { ApiError, json, withPatient } from "@/server/http";
import { audit } from "@/server/audit";
import { confirmUpload } from "@/server/report-upload";
import { confirmSchema } from "@/lib/report-extract";

/** The patient confirms the (edited) values → saved as a lab record linked to the original file. */
export const POST = withPatient<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  if (req.headers.get("x-sv-channel") === "VOICE") throw new ApiError(403, "Please check and confirm the values on screen.", "HUMAN_REQUIRED");
  const { id } = await params;
  const input = confirmSchema.parse(await req.json());
  const record = await confirmUpload({ patientId: user.profile.id, userId: user.id, uploadId: id, input });
  await audit({ userId: user.id, action: "REPORT_UPLOAD_CONFIRMED", entity: "HealthRecord", entityId: record.id });
  return json({ recordId: record.id }, 201);
});
