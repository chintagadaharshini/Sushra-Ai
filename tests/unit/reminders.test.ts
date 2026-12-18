// Reminder service against the seeded TEST database (TEST_DATABASE_URL only — see vitest.config.ts).
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { createReminder, getReminder, listReminders, setReminderStatus } from "@/server/reminders";
import type { SessionUser } from "@/server/session";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const user = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email }, include: { profile: true, doctorProfile: true, ashaProfile: true, preferences: true } })) as unknown as SessionUser;
const created: string[] = [];
afterAll(async () => {
  await prisma.reminder.deleteMany({ where: { id: { in: created } } });
  await prisma.$disconnect();
});

describe("reminders", () => {
  it("seeded workspace has one overdue and one upcoming reminder for Padma", async () => {
    const list = await listReminders(await user("padma.asha@sushra.in"));
    expect(list.find((r) => r.id === "ws-padma-reminder-1")).toMatchObject({ overdue: true, status: "PENDING" });
    expect(list.find((r) => r.id === "ws-padma-reminder-2")).toMatchObject({ overdue: false });
  });
  it("may name only a patient the user can see", async () => {
    const padma = await user("padma.asha@sushra.in");
    const due = new Date(Date.now() + 864e5).toISOString();
    const ok = await createReminder(padma, { title: "BP check", dueAt: due, patientId: "ws-padma-pat-19" }, "VOICE");
    created.push(ok.id);
    expect(ok.patient?.id).toBe("ws-padma-pat-19");
    await expect(createReminder(padma, { title: "x", dueAt: due, patientId: "ws-padma-pat-26" }, "UI")).rejects.toMatchObject({ status: 404 }); // revoked
    await expect(createReminder(padma, { title: "x", dueAt: due, patientId: "does-not-exist" }, "UI")).rejects.toMatchObject({ status: 404 });
  });
  it("is visible and changeable only by its owner", async () => {
    const padma = await user("padma.asha@sushra.in");
    const doctor = await user("dr.srinivas@sushra.in");
    const r = await createReminder(padma, { title: "Owner only", dueAt: new Date(Date.now() + 864e5).toISOString() }, "UI");
    created.push(r.id);
    await expect(getReminder(doctor, r.id)).rejects.toMatchObject({ status: 404 });
    await expect(setReminderStatus(doctor, r.id, "DONE")).rejects.toMatchObject({ status: 404 });
    expect((await setReminderStatus(padma, r.id, "DONE")).status).toBe("DONE");
    expect((await listReminders(padma)).map((x) => x.id)).not.toContain(r.id);
  });
});
