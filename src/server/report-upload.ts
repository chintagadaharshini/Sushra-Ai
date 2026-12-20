import "server-only";
// Report upload pipeline: validate → hash (duplicate check) → extract text (PDF text layer or OCR) →
// deterministic draft → patient edits and confirms → HealthRecord + LabResults with source lines.
// Uploaded content is untrusted: it is never executed, never rendered as HTML, never sent to an LLM.
import { createHash } from "node:crypto";
import path from "node:path";
import { prisma } from "./db";
import { ApiError } from "./http";
import { draftFromText, type ConfirmInput, type ReportDraft } from "@/lib/report-extract";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_SIDE = 2200;

export type FileKind = { mime: "application/pdf" | "image/png" | "image/jpeg"; kind: "pdf" | "image" };

/** Identifies the file by its first bytes (the declared type and file name are not trusted). */
export function sniff(bytes: Uint8Array): FileKind | null {
  const b = (i: number) => bytes[i];
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46 && b(4) === 0x2d) return { mime: "application/pdf", kind: "pdf" };
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47 && b(4) === 0x0d && b(5) === 0x0a && b(6) === 0x1a && b(7) === 0x0a) return { mime: "image/png", kind: "image" };
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return { mime: "image/jpeg", kind: "image" };
  return null;
}

const withTimeout = <T,>(p: Promise<T>, ms: number, what: string) =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new ApiError(422, `${what} took too long. Try a clearer or smaller file.`, "EXTRACTION_TIMEOUT")), ms))]);

async function pdfText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  if (pdf.numPages > 10) throw new ApiError(413, "PDFs with more than 10 pages are not supported.", "TOO_MANY_PAGES");
  const { text } = await extractText(pdf, { mergePages: true });
  return String(text);
}

async function ocr(bytes: Uint8Array): Promise<{ text: string; confidence: number }> {
  // Re-encode through sharp: decodes safely, drops metadata, bounds the size, improves OCR contrast.
  const sharp = (await import("sharp")).default;
  const img = await sharp(Buffer.from(bytes), { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, fit: "inside", withoutEnlargement: true })
    .grayscale()
    .normalize()
    .png()
    .toBuffer();
  const Tesseract = await import("tesseract.js");
  // Language data ships in node_modules (@tesseract.js-data/eng): no network access needed at runtime.
  const langPath = path.join(process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int");
  const worker = await Tesseract.createWorker("eng", 1, { langPath, cachePath: "/tmp/sushra-tessdata", gzip: true });
  try {
    const r = await worker.recognize(img);
    return { text: r.data.text, confidence: r.data.confidence };
  } finally {
    await worker.terminate();
  }
}

export async function ingestUpload(opts: { patientId: string; userId: string; fileName: string; bytes: Uint8Array }) {
  const { patientId, userId, bytes } = opts;
  if (bytes.byteLength === 0) throw new ApiError(400, "The file is empty.", "VALIDATION");
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new ApiError(413, "The file is larger than 5 MB.", "TOO_LARGE");
  const kind = sniff(bytes);
  if (!kind) throw new ApiError(415, "Only PDF, JPG or PNG reports can be uploaded.", "UNSUPPORTED_TYPE");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const dup = await prisma.reportUpload.findUnique({ where: { patientId_sha256: { patientId, sha256 } }, select: { id: true, recordId: true, status: true } });
  if (dup && dup.status !== "DISCARDED") throw Object.assign(new ApiError(409, "This exact file was already uploaded.", "DUPLICATE"), { duplicate: dup });

  let draft: ReportDraft;
  let status = "EXTRACTED";
  if (kind.kind === "pdf") {
    const text = await withTimeout(pdfText(bytes), 20_000, "Reading the PDF");
    if (text.replace(/\s/g, "").length < 20) {
      status = "NO_TEXT"; // scanned PDF without a text layer
      draft = { ...draftFromText("", "PDF_TEXT"), issues: ["This PDF has no readable text (it may be a scan). Upload a photo of the page (JPG/PNG) instead, or enter the values manually."] };
    } else draft = draftFromText(text, "PDF_TEXT");
  } else {
    const { text, confidence } = await withTimeout(ocr(bytes), 60_000, "Reading the image");
    draft = draftFromText(text, "OCR", Math.round(confidence));
  }
  const safeName = opts.fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "report";
  const data = { patientId, uploadedByUserId: userId, fileName: safeName, mimeType: kind.mime, sizeBytes: bytes.byteLength, sha256, content: Buffer.from(bytes), status, method: draft.method, ocrConfidence: draft.ocrConfidence, draft: draft as object };
  // A previously discarded copy of the same file is replaced.
  const upload = dup ? await prisma.reportUpload.update({ where: { id: dup.id }, data: { ...data, recordId: null } }) : await prisma.reportUpload.create({ data });
  return { uploadId: upload.id, status, draft };
}

const CATEGORY_BY_CODE: Record<string, string> = { HBA1C: "diabetes", FBS: "diabetes", PPBS: "diabetes", RBS: "diabetes", TCHOL: "lipid", LDL: "lipid", HDL: "lipid", TG: "lipid", TSH: "thyroid", FT4: "thyroid" };

/** Creates the HealthRecord from values the patient reviewed. Never adds ranges or values of its own. */
export async function confirmUpload(opts: { patientId: string; userId: string; uploadId: string; input: ConfirmInput }) {
  const up = await prisma.reportUpload.findFirst({ where: { id: opts.uploadId, patientId: opts.patientId }, select: { id: true, status: true, fileName: true } });
  if (!up) throw new ApiError(404, "Upload not found", "NOT_FOUND");
  if (up.status === "CONFIRMED") throw new ApiError(409, "This upload is already saved as a record.", "ALREADY_CONFIRMED");
  if (up.status === "DISCARDED") throw new ApiError(409, "This upload was discarded.", "DISCARDED");
  const { input } = opts;
  const codes = input.rows.map((r) => r.code);
  // A blood count makes it a "blood test", even when a sugar or cholesterol row is printed with it.
  const hasBloodCount = codes.some((c) => ["HGB", "WBC", "RBC", "PLT"].includes(c));
  const category = (hasBloodCount ? undefined : codes.map((c) => CATEGORY_BY_CODE[c]).find(Boolean)) ?? "blood_test";
  const outOfRange = input.rows.filter((r) => r.value !== null && ((r.refLow !== null && r.value < r.refLow) || (r.refHigh !== null && r.value > r.refHigh))).length;
  const record = await prisma.$transaction(async (tx) => {
    const rec = await tx.healthRecord.create({
      data: {
        patientId: opts.patientId, recordType: "LAB_REPORT", category, title: input.title, recordDate: new Date(`${input.reportDate}T09:00:00+05:30`),
        facilityName: input.facility || "Not stated on report", authorType: "LABORATORY", authorName: input.facility || "Uploaded report",
        source: "UPLOADED_REPORT", verificationStatus: "PATIENT_CONFIRMED_UPLOAD",
        summary: `Uploaded by the patient from “${up.fileName}”. ${input.rows.length} values read from the report and checked by the patient${outOfRange ? `; ${outOfRange} outside the printed range` : ""}. Not verified by a clinician.`,
        keywords: input.rows.map((r) => r.name.toLowerCase()).join(" "), authorUserId: opts.userId,
        detailsJson: JSON.stringify({ uploadId: up.id, fileName: up.fileName }),
        labResults: {
          create: input.rows.map((r, i) => ({ testCode: r.code, testName: r.name, value: r.value, valueText: r.valueText ?? null, unit: r.unit, refLow: r.refLow, refHigh: r.refHigh, refText: r.refText ?? null, sourceText: r.sourceLine ?? null, sortOrder: i })),
        },
      },
    });
    const done = await tx.reportUpload.updateMany({ where: { id: up.id, status: { in: ["EXTRACTED", "NO_TEXT"] } }, data: { status: "CONFIRMED", recordId: rec.id } });
    if (done.count !== 1) throw new ApiError(409, "This upload was just changed. Refresh and try again.", "CONFLICT");
    return rec;
  });
  return record;
}
