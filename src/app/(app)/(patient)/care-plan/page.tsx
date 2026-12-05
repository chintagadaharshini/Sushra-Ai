import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/session";
import { PageHeader } from "@/components/app/page-header";
import { TaskList } from "@/components/care/task-list";

export const metadata = { title: "My care plan" };

export default async function CarePlanPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return (
    <div>
      <PageHeader title="My care plan" subtitle="Follow-ups and referrals from your doctor. Tell them when you've done one, or what is stopping you — your care team confirms completion." />
      <h2 className="mb-3 text-lg font-bold">To do</h2>
      <TaskList src="/api/tasks" viewer={{ id: user.id, role: "PATIENT" }} emptyText="Nothing to do right now. Your doctor's follow-ups will appear here." />
      <h2 className="mb-3 mt-8 text-lg font-bold">All tasks, including completed</h2>
      <TaskList src="/api/tasks?all=1" viewer={{ id: user.id, role: "PATIENT" }} emptyText="No tasks yet." />
    </div>
  );
}
