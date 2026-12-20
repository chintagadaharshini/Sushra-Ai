"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BellRing, Check, FileUp, HeartHandshake, HeartPulse, Languages, Mic, PlayCircle, ShieldCheck, Users, X } from "lucide-react";
import { create } from "zustand";
import { useI18n } from "@/lib/i18n/client";
import { msg, type MessageKey } from "@/lib/i18n/messages";
import { Button } from "@/components/ui/button";
import { LanguageSwitch } from "./language-switch";
import { ReadAloud } from "./read-aloud";
import type { Role } from "@/lib/domain";

interface Step { icon: typeof Mic; title: MessageKey; body: MessageKey; language?: boolean }

const LANGUAGE: Step = { icon: Languages, title: msg("Choose your language"), body: msg("The whole app changes to the language you choose. You can change it any time at the top of the screen."), language: true };
const SPEAK: Step = { icon: Mic, title: msg("Just speak"), body: msg("Press the round microphone button at the bottom and say what you need. You do not have to type.") };

/** At most five steps for every role. */
export const ONBOARDING_STEPS: Record<Role, Step[]> = {
  PATIENT: [
    LANGUAGE,
    SPEAK,
    { icon: FileUp, title: msg("Add and understand reports"), body: msg("Take a photo of your lab report in Health Records. Then press Read aloud to hear what it says in simple words.") },
    { icon: BellRing, title: msg("Follow your care plan"), body: msg("Your Dashboard shows follow-ups from your doctor and your appointments. Tell them when a task is done.") },
    { icon: ShieldCheck, title: msg("Share safely"), body: msg("Only people you choose can see your records. Show a doctor a QR code, and stop sharing any time in Privacy & Sharing.") },
  ],
  ASHA: [
    LANGUAGE,
    SPEAK,
    { icon: Users, title: msg("Find or register a patient"), body: msg("Open My Patients to see people who share records with you, or register a new patient who has no phone or email.") },
    { icon: HeartPulse, title: msg("Record a home visit"), body: msg("Open the patient, enter blood pressure, weight or sugar, and press Save visit. You can also say the readings.") },
    { icon: BellRing, title: msg("See who needs you"), body: msg("Your Dashboard shows visits that are due, follow-ups and reminders. Press Read aloud to hear them.") },
  ],
  DOCTOR: [
    LANGUAGE,
    SPEAK,
    { icon: Users, title: msg("See your patients"), body: msg("My Patients lists only people who share their records with you. Access ends when they stop sharing.") },
    { icon: HeartPulse, title: msg("Review flagged reports"), body: msg("Your Dashboard shows lab values outside the lab's range and overdue follow-ups.") },
    { icon: HeartHandshake, title: msg("Plan the next step"), body: msg("Add a note, a prescription or a follow-up task. The patient sees it in their app.") },
  ],
};

const useTour = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({ open: false, setOpen: (open) => set({ open }) }));

// Remembered per account on this device, so on a shared phone each person sees it once.
const seenKey = (userId: string) => `sushra-onboarding:${userId}`;
const storage = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string) => { try { localStorage.setItem(k, "done"); } catch { /* private mode: shown again next time */ } } };

export function Onboarding({ userId, role }: { userId: string; role: Role }) {
  const { open, setOpen } = useTour();
  useEffect(() => {
    if (!storage.get(seenKey(userId))) setOpen(true);
  }, [userId, setOpen]);
  if (!open) return null;
  return <Tour steps={ONBOARDING_STEPS[role]} onClose={() => { storage.set(seenKey(userId)); setOpen(false); }} />;
}

function Tour({ steps, onClose }: { steps: Step[]; onClose: () => void }) {
  const { tr } = useI18n();
  const [i, setI] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const d = dialog.current;
    d?.showModal(); // native modal: keeps keyboard focus inside, Escape closes it
    return () => d?.close();
  }, []);
  useEffect(() => heading.current?.focus(), [i]);
  const { icon: Icon, title, body, language } = steps[i];
  const last = i === steps.length - 1;
  return (
    <dialog ref={dialog} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-labelledby="tour-title" data-testid="onboarding"
      className="m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-3xl bg-white p-5 text-ink shadow-2xl backdrop:bg-ink/60 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-muted">{tr("Step {0} of {1}", i + 1, steps.length)}</p>
        <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-ink-soft hover:bg-cream cursor-pointer"><X className="size-4" aria-hidden />{tr("Skip")}</button>
      </div>
      <div className="mt-2 flex gap-1.5" aria-hidden>{steps.map((s, n) => <span key={s.title} className={`h-1.5 flex-1 rounded-full ${n <= i ? "bg-brand-600" : "bg-line"}`} />)}</div>
      <span className="mx-auto mt-6 grid size-20 place-items-center rounded-3xl bg-brand-50 text-brand-700"><Icon className="size-10" aria-hidden /></span>
      <h2 id="tour-title" ref={heading} tabIndex={-1} className="mt-4 text-center text-2xl font-extrabold outline-none">{tr(title)}</h2>
      <p className="mt-2 text-center text-[1.05rem] text-ink-soft">{tr(body)}</p>
      {language && <div className="mt-4"><LanguageSwitch savePreference large /></div>}
      <div className="mt-4 flex justify-center"><ReadAloud key={i} text={`${tr(title)}. ${tr(body)}`} className="items-center" /></div>
      <div className="mt-6 grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="lg" disabled={i === 0} onClick={() => setI(i - 1)}><ArrowLeft aria-hidden />{tr("Back")}</Button>
        {last
          ? <Button type="button" variant="brand" size="lg" onClick={onClose}><Check aria-hidden />{tr("Start")}</Button>
          : <Button type="button" variant="brand" size="lg" onClick={() => setI(i + 1)}>{tr("Next")}<ArrowRight aria-hidden /></Button>}
      </div>
    </dialog>
  );
}

export function ReplayOnboarding() {
  const { tr } = useI18n();
  const setOpen = useTour((s) => s.setOpen);
  return <Button type="button" variant="brand" onClick={() => setOpen(true)}><PlayCircle aria-hidden />{tr("Show the introduction again")}</Button>;
}
