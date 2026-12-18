import { ApiError, json, withPatient } from "@/server/http";
import { audit } from "@/server/audit";
import { enforce } from "@/server/rate-limit";
import { ingestUpload, MAX_UPLOAD_BYTES } from "@/server/report-upload";

export const runtime = "nodejs";
export const maxDuration = 90;

/** Patient uploads a PDF/JPG/PNG lab report → returns an editable extraction draft (nothing is saved as a record yet). */
export const POST = withPatient(async (req, user) => {
  if (req.headers.get("x-sv-channel") === "VOICE") throw new ApiError(403, "Upload reports on screen.", "HUMAN_REQUIRED");
  enforce("upload", user.id);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 64 * 1024) throw new ApiError(413, "The file is larger than 5 MB.", "TOO_LARGE");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") throw new ApiError(400, "Choose a file to upload.", "VALIDATION");
  try {
    const r = await ingestUpload({ patientId: user.profile.id, userId: user.id, fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    await audit({ userId: user.id, action: "REPORT_UPLOADED", entity: "ReportUpload", entityId: r.uploadId });
    return json(r, 201);
  } catch (e) {
    const dup = (e as { duplicate?: { id: string; recordId: string | null } }).duplicate;
    if (dup) return json({ error: "This exact file was already uploaded.", code: "DUPLICATE", uploadId: dup.id, recordId: dup.recordId }, 409);
    throw e;
  }
});
