import { getI18n } from "@/lib/i18n/server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/session";
import { PageHeader } from "@/components/app/page-header";
import { TaskList } from "@/components/care/task-list";

export async function generateMetadata() {
  const { tr } = await getI18n();
  return { title: tr("My care plan") };
}

export default async function CarePlanPage() {
  const { tr } = await getI18n();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return (
    <div>
      <PageHeader title={tr("My care plan")} subtitle={tr("Follow-ups and referrals from your doctor. Tell them when you've done one, or what is stopping you — your care team confirms completion.")} />
      <h2 className="mb-3 text-lg font-bold">{tr("To do")}</h2>
      <TaskList src="/api/tasks" viewer={{ id: user.id, role: "PATIENT" }} emptyText={tr("Nothing to do right now. Your doctor's follow-ups will appear here.")} />
      <h2 className="mb-3 mt-8 text-lg font-bold">{tr("All tasks, including completed")}</h2>
      <TaskList src="/api/tasks?all=1" viewer={{ id: user.id, role: "PATIENT" }} emptyText={tr("No tasks yet.")} />
    </div>
  );
}
