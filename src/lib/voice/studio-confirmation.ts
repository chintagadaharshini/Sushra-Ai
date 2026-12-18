// The Studio voice bridge is intentionally stricter than explicit typed/card input.
// It must never save a medical diary entry based on a possibly misheard "yes".
import type { Pending } from "./store";
import type { Lang } from "../domain";

export function requiresManualDiaryConfirmation(pending: Pending | undefined, answer: string): boolean {
  return answer === "yes" && pending?.kind === "confirm" && !!pending.diary;
}

export function diaryConfirmationNotice(lang: Lang): string {
  return {
    en: "Review the health entry on screen and press Yes or type yes to save.",
    te: "ఆరోగ్య వివరాలను తెరపై చూసి, సేవ్ చేయడానికి అవును నొక్కండి లేదా yes అని టైప్ చేయండి.",
    hi: "स्वास्थ्य विवरण की जाँच करें और सहेजने के लिए हाँ दबाएँ या yes टाइप करें।",
  }[lang];
}
