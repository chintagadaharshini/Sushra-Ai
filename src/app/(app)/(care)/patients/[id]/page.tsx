import { getI18n } from "@/lib/i18n/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertCircle, ArrowLeft, ChevronRight, LineChart, ShieldCheck, UserRound } from "lucide-react";
import { getSessionUser } from "@/server/session";
import { activeCareConsent, activeConsentWhere, listCarePatients } from "@/server/care";
import { PatientCarePlan } from "@/components/care/patient-care-plan";
import { getHealthDataProvider } from "@/server/abdm";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RECORD_TYPE_LABEL, cityName, formatDate, sourceLabel } from "@/lib/domain";
import { CareEntryForms } from "./care-entry-forms";
import { ActivePatientVoiceContext } from "../voice-context";
import { TryCommand } from "@/components/app/try-command";

export async function generateMetadata() {
  const { tr } = await getI18n();
  return { title: tr("Patient") };
}

export default async function CarePatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { tr, tx, uiLang } = await getI18n();
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const consent = await activeCareConsent(user.id, id);
  if (!consent) {
    await audit({ userId: user.id, action: "PATIENT_VIEW", entity: "PatientProfile", entityId: id, outcome: "DENIED" });
    notFound();
  }
  const [patient, records, list] = await Promise.all([prisma.patientProfile.findUnique({ where: { id } }), getHealthDataProvider().listRecords(id), listCarePatients(user.id)]);
  const number = list.find((p) => p.patientId === id)?.number;
  if (!patient) notFound();
  await audit({ userId: user.id, action: "PATIENT_VIEW", entity: "PatientProfile", entityId: id });
  const age = new Date().getFullYear() - patient.yearOfBirth;
  // ASHA workers this patient currently shares with (the only ones a task may be assigned to).
  const shares = user.role === "DOCTOR" ? await prisma.consentRecord.findMany({ where: { patientId: id, purpose: "CARE_ACCESS", grantedToUserId: { not: null }, ...activeConsentWhere() }, select: { grantedToUserId: true } }) : [];
  const ashaOptions = shares.length
    ? (await prisma.ashaProfile.findMany({ where: { userId: { in: shares.map((c) => c.grantedToUserId!) } }, select: { userId: true, fullName: true, village: true } })).map((a) => ({ userId: a.userId, name: `${a.fullName} (ASHA, ${a.village})` }))
    : [];

  return (
    <div>
      <ActivePatientVoiceContext id={id} name={patient.fullName} number={number} />
      <Link href="/patients" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{tr("My patients")}</Link>
      <div className="mb-6 flex flex-wrap items-center gap-4 rounded-3xl border border-line bg-white p-5 shadow-soft">
        <span className="grid size-16 place-items-center rounded-2xl bg-brand-100 text-2xl font-bold text-brand-800">{patient.fullName[0]}</span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold tracking-tight" data-testid="patient-name">{patient.fullName}{number ? <span className="ml-2 align-middle text-base font-bold text-muted" data-testid="active-patient-number">#{number}</span> : null}</h1>
          <p className="text-muted">{tx(patient.gender)} · {tr("{0} years", age)} · {cityName(patient.city ?? patient.state, uiLang)}{patient.bloodGroup ? tr(" · Blood group {0}", patient.bloodGroup) : ""} · {tr("Health ID")} {patient.healthId}</p>
        </div>
        <Badge tone="brand"><ShieldCheck aria-hidden />{tr("Shared with you")}{consent.expiresAt ? tr(" until {0}", formatDate(consent.expiresAt, uiLang)) : ""}</Badge>
        {user.role === "ASHA" && <TryCommand cmd={tr("Add visit BP 130 over 85 weight 60 kg")} />}
        <Link href={`/patients/${id}/timeline`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-canvas px-4 text-sm font-semibold hover:border-brand-300"><LineChart className="size-4" aria-hidden />{tr("Timeline & trends")}</Link>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader><CardTitle>{tr("Health records")}</CardTitle><span className="text-sm text-muted">{tr("{0} total", records.length)}</span></CardHeader>
          <CardContent>
            <ol className="space-y-2">
              {records.map((r) => (
                <li key={r.id}>
                  <Link href={`/patients/${id}/records/${r.id}`} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 hover:border-brand-300 hover:bg-brand-50/40">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{tx(r.title)}</span>
                      <span className="block text-sm text-muted">{formatDate(r.recordDate, uiLang)} · {tx(r.facilityName)}</span>
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        <Badge>{tx(RECORD_TYPE_LABEL[r.recordType])}</Badge>
                        <Badge tone={r.authorType === "PATIENT" ? "warn" : "neutral"}><UserRound aria-hidden />{tx(sourceLabel(r))}</Badge>
                        {r.abnormalCount > 0 && <Badge tone="warn"><AlertCircle aria-hidden />{tr("{0} outside lab range", r.abnormalCount)}</Badge>}
                      </span>
                    </span>
                    <ChevronRight className="size-5 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        <div className="xl:col-span-2">
          <CareEntryForms patientId={id} role={user.role === "DOCTOR" ? "DOCTOR" : "ASHA"} patientName={patient.fullName} />
        </div>
      </div>
      <div className="mt-6">
        <PatientCarePlan patientId={id} viewer={{ id: user.id, role: user.role === "DOCTOR" ? "DOCTOR" : "ASHA" }} ashaOptions={ashaOptions} recordOptions={records.slice(0, 20).map((r) => ({ id: r.id, label: `${r.title} · ${formatDate(r.recordDate, uiLang)}` }))} />
      </div>
    </div>
  );
}
