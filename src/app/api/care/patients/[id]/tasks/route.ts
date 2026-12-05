import { ApiError, json, withAuth } from "@/server/http";
import { createTask, listTasks } from "@/server/care-tasks";
import { createTaskSchema } from "@/lib/care-tasks";

/** Doctor creates a follow-up task or referral for a consenting patient (on screen only). */
export const POST = withAuth<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  if (req.headers.get("x-sv-channel") === "VOICE") throw new ApiError(403, "Care tasks must be created on screen.", "HUMAN_REQUIRED");
  const { id } = await params;
  const task = await createTask(user, id, createTaskSchema.parse(await req.json()));
  return json({ task }, 201);
}, ["DOCTOR"]);

export const GET = withAuth<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  const { id } = await params;
  const includeClosed = new URL(req.url).searchParams.get("all") === "1";
  return json({ tasks: await listTasks(user, { patientId: id, includeClosed }) });
}, ["DOCTOR", "ASHA"]);
