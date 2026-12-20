import { getI18n } from "@/lib/i18n/server";
import Link from "next/link";
import { History } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { TrendsView } from "@/components/health/trends-view";

export default async function TrendsPage() {
  const { tr } = await getI18n();
  return (
    <div>
      <PageHeader title={tr("Health trends")} subtitle={tr("Your lab results and home readings over time.")}>
        <Link href="/timeline" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 font-semibold hover:border-brand-300"><History className="size-4" aria-hidden />{tr("Timeline")}</Link>
      </PageHeader>
      <TrendsView />
    </div>
  );
}
