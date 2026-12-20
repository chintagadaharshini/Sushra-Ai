import { getI18n } from "@/lib/i18n/server";
import { ReportUploader } from "@/components/records/report-uploader";
import { PageHeader } from "@/components/app/page-header";

export async function generateMetadata() {
  const { tr } = await getI18n();
  return { title: tr("Upload a report") };
}

export default async function UploadReportPage() {
  const { tr } = await getI18n();
  return (
    <div>
      <PageHeader title={tr("Upload a lab report")} subtitle={tr("PDF, JPG or PNG up to 5 MB. Sushra reads the values, you check them, and only then are they saved.")} />
      <ReportUploader />
    </div>
  );
}
