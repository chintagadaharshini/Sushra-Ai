import { getI18n } from "@/lib/i18n/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Search, ShieldCheck, UserPlus } from "lucide-react";
import { getSessionUser } from "@/server/session";
import { listCarePatients } from "@/server/care";
import { PageHeader } from "@/components/app/page-header";
import { TryCommand } from "@/components/app/try-command";
import { ActivePatientBanner, CarePatientsVoiceContext } from "./voice-context";
import { cityName, formatDate } from "@/lib/domain";

export async function generateMetadata() {
  const { tr } = await getI18n();
  return { title: tr("My patients") };
}

export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { tr, uiLang, tx } = await getI18n();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const { q } = await searchParams;
  const patients = await listCarePatients(user.id, q);
  return (
    <div>
      <CarePatientsVoiceContext ids={patients.map((p) => p.patientId)} />
      <PageHeader title={tr("My patients")} subtitle={tr("Patients who have chosen to share their records with you. Access ends when they revoke it or it expires.")}>
        {user.role === "ASHA" && (
          <Link href="/patients/register" className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700"><UserPlus className="size-4" aria-hidden />{tr("Register patient")}</Link>
        )}
        <TryCommand cmd={tr("Open my patients")} />
      </PageHeader>
      <ActivePatientBanner />
      <form className="relative mb-5" role="search">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-muted" aria-hidden />
        <input name="q" defaultValue={q} aria-label={tr("Search patients")} placeholder={tr("Search by name, city or Health ID — or say “select patient 12”")} className="h-12 w-full rounded-xl border border-line bg-white pl-10 pr-3 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
      </form>
      {patients.length === 0 && <p className="rounded-2xl border border-line bg-white p-8 text-center text-muted">{q ? tr("No patients match.") : tr("No patients are sharing their records with you yet.")}</p>}
      <ol className="space-y-2.5">
        {patients.map((p) => (
          <li key={p.patientId}>
            <Link href={`/patients/${p.patientId}`} data-testid="patient-row" className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white p-4 shadow-soft hover:border-brand-300">
              <span className="w-8 shrink-0 text-center text-sm font-bold text-muted" data-testid="patient-number" aria-label={tr("Patient number {0}", p.number)}>{p.number}</span>
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-100 text-lg font-bold text-brand-800">{p.fullName[0]}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{p.fullName}</span>
                <span className="block text-sm text-muted">{tx(p.gender)} · {tr("{0} years", new Date().getFullYear() - p.yearOfBirth)} · {cityName(p.city ?? "—", uiLang)} · {tr("Health ID")} {p.healthId}</span>
              </span>
              <span className="text-right text-xs text-muted">
                <span className="flex items-center justify-end gap-1 font-semibold text-brand-700"><ShieldCheck className="size-3.5" aria-hidden />{tr("Shared")}{p.accessUntil ? tr(" until {0}", formatDate(p.accessUntil, uiLang)) : ""}</span>
                {tr("{0} records", p.recordCount)}{p.lastRecord ? tr(" · last {0}", formatDate(p.lastRecord.date, uiLang)) : ""}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
