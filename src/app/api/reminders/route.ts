import { json, withAuth } from "@/server/http";
import { audit, channelOf } from "@/server/audit";
import { createReminder, listReminders } from "@/server/reminders";
import { REMINDER_STATUSES, reminderCreateSchema, type ReminderStatus } from "@/lib/reminders";

/** The signed-in user's reminders (default: pending, overdue first). */
export const GET = withAuth(async (req, user) => {
  const s = new URL(req.url).searchParams.get("status")?.toUpperCase();
  const status = (REMINDER_STATUSES as readonly string[]).includes(s ?? "") ? (s as ReminderStatus) : "PENDING";
  return json({ reminders: await listReminders(user, { status }) });
});

/** Voice reminders reach this route only after the user confirmed date, time, title and patient. */
export const POST = withAuth(async (req, user) => {
  const input = reminderCreateSchema.parse(await req.json());
  const channel = channelOf(req);
  const reminder = await createReminder(user, input, channel);
  await audit({ userId: user.id, action: "REMINDER_CREATED", entity: "Reminder", entityId: reminder.id, channel });
  return json({ reminder }, 201);
});
