import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/server/session";
import { canViewPatient } from "@/server/care";
import { prisma } from "@/server/db";
import { PageHeader } from "@/components/app/page-header";
import { TimelineView } from "@/components/health/timeline-view";
import { TrendsView } from "@/components/health/trends-view";

// Care-team view of a consenting patient's timeline and trends (same access rule as records).
export default async function PatientTimelinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!(await canViewPatient(user, id))) notFound();
  const p = await prisma.patientProfile.findUnique({ where: { id }, select: { fullName: true } });
  if (!p) notFound();
  return (
    <div>
      <PageHeader title={`${p.fullName} · timeline & trends`} subtitle="Shared with you by the patient. Patient-reported readings are labelled as such." />
      <h2 className="mb-3 text-xl font-bold">Trends</h2>
      <TrendsView patientId={id} />
      <h2 className="mb-3 mt-8 text-xl font-bold">Timeline</h2>
      <TimelineView patientId={id} />
    </div>
  );
}
