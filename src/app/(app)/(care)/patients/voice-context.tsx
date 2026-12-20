"use client";
import { useI18n } from "@/lib/i18n/client";
import { useEffect } from "react";
import { UserRoundCheck } from "lucide-react";
import { useAssistant } from "@/lib/voice/store";

/** Lets the assistant resolve "open the first one" on the patients list. */
export function CarePatientsVoiceContext({ ids }: { ids: string[] }) {
  const setCtx = useAssistant((s) => s.setCtx);
  useEffect(() => setCtx({ visiblePatientIds: ids }), [ids, setCtx]);
  return null;
}

/**
 * Opening a patient's page makes her the active patient. A visit draft or pending visit for anyone
 * else is dropped, so values can never be saved to the wrong person.
 */
export function ActivePatientVoiceContext({ id, name, number }: { id: string; name: string; number?: number }) {
  useEffect(() => {
    const s = useAssistant.getState();
    const { visitDraft, pending, reminderDraft } = s.ctx;
    s.setCtx({
      activePatient: { id, name, number },
      ...(visitDraft && visitDraft.patientId !== id ? { visitDraft: undefined } : {}),
      ...(reminderDraft?.patientId && reminderDraft.patientId !== id ? { reminderDraft: undefined } : {}),
      ...(pending?.kind === "confirm" && ((pending.visit && pending.visit.patientId !== id) || (pending.reminder?.patientId && pending.reminder.patientId !== id)) ? { pending: undefined } : {}),
    });
  }, [id, name, number]);
  return null;
}

/** "Active patient: …" indicator (from the assistant's session memory). */
export function ActivePatientBanner() {
  const { tr } = useI18n();
  const active = useAssistant((s) => s.ctx.activePatient);
  if (!active) return null;
  return (
    <p role="status" data-testid="active-patient" className="mb-4 flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm text-brand-800">
      <UserRoundCheck className="size-4" aria-hidden />
      {tr("Active patient:")} <b>{active.name}</b>{active.number ? ` · #${active.number}` : ""}
    </p>
  );
}
