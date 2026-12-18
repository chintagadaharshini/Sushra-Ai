import { z } from "zod";
import { json, withPatient } from "@/server/http";
import { audit, channelOf } from "@/server/audit";
import { saveDiaryEntry } from "@/server/health-timeline";
import { measurementInputSchema, symptomInputSchema } from "@/lib/health-diary";

// Patient health diary (blood pressure, glucose, weight, symptoms). Saved as PATIENT_REPORTED.
// Voice entries reach this route only after the patient confirmed the parsed values on screen.
const body = z.discriminatedUnion("type", [
  z.object({ type: z.literal("measurement"), measurement: measurementInputSchema }).strict(),
  z.object({ type: z.literal("symptom") }).merge(symptomInputSchema).strict(),
]);

export const POST = withPatient(async (req, user) => {
  const b = body.parse(await req.json());
  const channel = channelOf(req);
  const entry = b.type === "measurement" ? { type: "measurement" as const, measurement: b.measurement } : { type: "symptom" as const, codes: b.codes, description: b.description };
  const saved = await saveDiaryEntry({ patientId: user.profile.id, userId: user.id, entry, channel, source: "PATIENT_REPORTED" });
  await audit({ userId: user.id, action: b.type === "measurement" ? "MEASUREMENT_RECORDED" : "SYMPTOM_RECORDED", entity: b.type === "measurement" ? "HealthMeasurement" : "SymptomEntry", entityId: saved.id, channel });
  return json({ id: saved.id }, 201);
});
