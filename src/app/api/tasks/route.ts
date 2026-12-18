import { json, withAuth } from "@/server/http";
import { listTasks } from "@/server/care-tasks";

/** Patient: own care plan. Doctor: tasks for consenting patients. ASHA: tasks assigned to them. */
export const GET = withAuth(async (req, user) => {
  const includeClosed = new URL(req.url).searchParams.get("all") === "1";
  return json({ tasks: await listTasks(user, { includeClosed }) });
});
