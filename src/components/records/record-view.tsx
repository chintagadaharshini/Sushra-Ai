import { getI18n } from "@/lib/i18n/server";
import Link from "next/link";
import { ArrowLeft, Building2, CalendarDays, FileCode2, ShieldCheck, UserRound, HeartHandshake } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RECORD_TYPE_LABEL, formatDate, sourceLabel, type RecordDetailDTO } from "@/lib/domain";
import { KeyAlert } from "@/components/app/key-alert";
import { explainRecord } from "@/lib/explain";
import { LabTable } from "./lab-table";
import { ExplainPanel } from "./explain-panel";
import { SelectRecord } from "./select-record";

type Med = { name: string; dose: string; frequency: string; duration: string };

export async function RecordView({ record, backHref, backLabel, llmAvailable, patientName }: { record: RecordDetailDTO; backHref: string; backLabel: string; llmAvailable: boolean; patientName?: string }) {
  const { tr, tx, uiLang } = await getI18n();
  const d = record.details as { chiefComplaint?: string; clinicianNotes?: string; plan?: string[]; followUp?: string; medications?: Med[]; findings?: string; impression?: string; readings?: { date: string; value: string }[]; vitals?: { bp?: string; weight?: string; sugar?: string }; notes?: string };

  // The same grounded explanation as the "Explain" panel: only values and ranges printed on the report.
  const key = record.labResults.length > 0 ? explainRecord(record, uiLang) : null;

  return (
    <div>
      <SelectRecord id={record.id} />
      <Link href={backHref} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> {backLabel}
      </Link>
      {patientName && <p className="mb-1 text-sm font-semibold text-muted">{tr("Patient:")} {patientName}</p>}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex flex-wrap gap-1.5">
            <Badge>{tx(RECORD_TYPE_LABEL[record.recordType])}</Badge>
            {record.authorType === "PATIENT" ? (
              <Badge tone="warn"><UserRound aria-hidden />{tr("Self-reported · not checked by a doctor")}</Badge>
            ) : record.authorType === "ASHA" ? (
              <Badge tone="brand"><HeartHandshake aria-hidden />{tx(sourceLabel(record))}</Badge>
            ) : (
              <Badge tone="brand"><ShieldCheck aria-hidden />{tx(sourceLabel(record))}</Badge>
            )}
          </div>
          <h1 className="text-[1.75rem] font-extrabold tracking-tight" data-testid="record-title">{tx(record.title)}</h1>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[0.95rem] text-muted">
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" aria-hidden />{formatDate(record.recordDate, uiLang)}</span>
            <span className="inline-flex items-center gap-1.5"><Building2 className="size-4" aria-hidden />{tx(record.facilityName)}</span>
            <span className="inline-flex items-center gap-1.5"><UserRound className="size-4" aria-hidden />{record.authorName}</span>
          </p>
        </div>
        <a href={`/api/records/${record.id}/fhir`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-semibold hover:bg-cream" title={tr("Download as an HL7 FHIR R4 Bundle (JSON)")}>
          <FileCode2 className="size-4" aria-hidden /> FHIR R4 JSON
        </a>
      </div>

      {key && <KeyAlert title={tr("Key result")} lines={[key.summary]} speech={`${key.intro} ${key.summary} ${key.caution}`} tone={key.items.some((i) => i.status === "low" || i.status === "high") ? "warn" : "ok"} />}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <Card>
            <CardHeader><CardTitle>{tr("Summary")}</CardTitle></CardHeader>
            <CardContent><p className="text-[0.95rem] text-ink-soft">{record.summary}</p></CardContent>
          </Card>

          {record.labResults.length > 0 && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>{tr("Results")}</CardTitle>
                  <p className="text-sm text-muted">{tr("Compared only against the reference range printed by the lab.")}</p>
                </div>
              </CardHeader>
              <CardContent>
                <LabTable results={record.labResults} />
                {typeof (record.details as { uploadId?: unknown }).uploadId === "string" && (
                  <p className="mt-3 text-sm text-ink-soft">
                    {tr("Values were read from an uploaded file and checked by the patient — not verified by a clinician.")}{" "}
                    <a className="font-semibold text-brand-700 underline" href={`/api/reports/${(record.details as { uploadId: string }).uploadId}/file`} target="_blank" rel="noopener noreferrer" data-testid="original-file">{tr("View original file")}</a>
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {(d.chiefComplaint || d.plan) && (
            <Card>
              <CardHeader><CardTitle>{tr("Consultation notes")} <span className="text-sm font-normal text-muted">({tr("clinician-authored")})</span></CardTitle></CardHeader>
              <CardContent className="space-y-3 text-[0.95rem]">
                {d.chiefComplaint && <p><b>{tr("Reason for visit:")}</b> {d.chiefComplaint}</p>}
                {d.clinicianNotes && <p><b>{tr("Notes:")}</b> {d.clinicianNotes}</p>}
                {d.plan && (<div><b>{tr("Plan:")}</b><ul className="ml-5 mt-1 list-disc">{d.plan.map((p) => <li key={p}>{p}</li>)}</ul></div>)}
                {d.followUp && <p><b>{tr("Follow-up:")}</b> {d.followUp}</p>}
              </CardContent>
            </Card>
          )}

          {d.medications && (
            <Card>
              <CardHeader><CardTitle>{tr("Medicines prescribed")}</CardTitle></CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[0.95rem]">
                    <thead className="text-sm text-muted max-sm:sr-only"><tr><th className="py-2 pr-3">{tr("Medicine")}</th><th className="pr-3">{tr("Dose")}</th><th className="pr-3">{tr("When")}</th><th>{tr("Duration")}</th></tr></thead>
                    <tbody>{d.medications.map((m) => (<tr key={m.name} data-original className="border-t border-line max-sm:flex max-sm:flex-wrap max-sm:gap-x-4 max-sm:py-2.5"><td className="font-semibold max-sm:w-full sm:py-2.5 sm:pr-3">{m.name}</td><td className="pr-3">{m.dose}</td><td className="pr-3">{m.frequency}</td><td>{m.duration}</td></tr>))}</tbody>
                  </table>
                </div>
                <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-warn">{tr("Take medicines only as your doctor wrote. Don't start, stop or change any medicine without asking your doctor or pharmacist.")}</p>
              </CardContent>
            </Card>
          )}

          {(d.findings || d.impression) && (
            <Card>
              <CardHeader><CardTitle>{tr("Radiology report")}</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-[0.95rem]">
                {d.findings && <p><b>{tr("Findings:")}</b> {d.findings}</p>}
                {d.impression && <p><b>{tr("Impression:")}</b> {d.impression}</p>}
              </CardContent>
            </Card>
          )}

          {d.readings && (
            <Card>
              <CardHeader><CardTitle>{tr("Self-entered readings")}</CardTitle></CardHeader>
              <CardContent>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {d.readings.map((r) => (<li key={r.date} className="rounded-xl bg-cream p-3"><p className="text-xs text-muted">{formatDate(r.date, uiLang)}</p><p className="font-bold">{r.value} <span className="text-xs font-normal">mmHg</span></p></li>))}
                </ul>
              </CardContent>
            </Card>
          )}
          {(d.vitals || (record.recordType === "HOME_VISIT" && d.notes)) && (
            <Card>
              <CardHeader><CardTitle>{tr("Home visit readings")}</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {d.vitals?.bp && <li className="rounded-xl bg-cream p-3"><p className="text-xs text-muted">{tr("Blood pressure")}</p><p className="font-bold">{d.vitals.bp}</p></li>}
                  {d.vitals?.weight && <li className="rounded-xl bg-cream p-3"><p className="text-xs text-muted">{tr("Weight")}</p><p className="font-bold">{d.vitals.weight}</p></li>}
                  {d.vitals?.sugar && <li className="rounded-xl bg-cream p-3"><p className="text-xs text-muted">{tr("Blood sugar")}</p><p className="font-bold">{d.vitals.sugar}</p></li>}
                </ul>
                {d.notes && <p className="text-[0.95rem]"><b>{tr("Notes:")}</b> {d.notes}</p>}
              </CardContent>
            </Card>
          )}
        </div>
        <div className="xl:col-span-2">
          <ExplainPanel recordId={record.id} llmAvailable={llmAvailable} isLab={record.labResults.length > 0} />
        </div>
      </div>
    </div>
  );
}
