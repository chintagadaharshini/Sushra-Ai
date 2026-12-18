import { json, withAuth } from "@/server/http";
import { audit, channelOf } from "@/server/audit";
import { getReminder, setReminderStatus } from "@/server/reminders";
import { reminderPatchSchema } from "@/lib/reminders";

type Ctx = { params: Promise<{ id: string }> };

/** Used to verify that a confirmed voice reminder was really stored. */
export const GET = withAuth<Ctx>(async (_req, user, { params }) => json({ reminder: await getReminder(user, (await params).id) }));

export const PATCH = withAuth<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  const { status } = reminderPatchSchema.parse(await req.json());
  const reminder = await setReminderStatus(user, id, status);
  await audit({ userId: user.id, action: `REMINDER_${status}`, entity: "Reminder", entityId: id, channel: channelOf(req) });
  return json({ reminder });
});
