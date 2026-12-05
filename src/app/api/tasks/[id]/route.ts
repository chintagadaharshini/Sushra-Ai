import { ApiError, json, withAuth } from "@/server/http";
import { updateTask } from "@/server/care-tasks";
import { updateTaskSchema } from "@/lib/care-tasks";

/** Status change (start / report done / report barrier / verify / reopen / cancel), checked by transition(). */
export const PATCH = withAuth<{ params: Promise<{ id: string }> }>(async (req, user, { params }) => {
  if (req.headers.get("x-sv-channel") === "VOICE") throw new ApiError(403, "Please update care tasks on screen.", "HUMAN_REQUIRED");
  const { id } = await params;
  return json({ task: await updateTask(user, id, updateTaskSchema.parse(await req.json())) });
});
