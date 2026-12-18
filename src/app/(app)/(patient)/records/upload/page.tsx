import { ReportUploader } from "@/components/records/report-uploader";
import { PageHeader } from "@/components/app/page-header";

export const metadata = { title: "Upload a report" };

export default function UploadReportPage() {
  return (
    <div>
      <PageHeader title="Upload a lab report" subtitle="PDF, JPG or PNG up to 5 MB. Sushra reads the values, you check them, and only then are they saved." />
      <ReportUploader />
    </div>
  );
}
