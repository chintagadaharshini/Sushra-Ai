// Reminders: shared validation (client + server) and a deterministic multilingual resolver for
// "today / tomorrow / day after tomorrow" and explicit times, always in Asia/Kolkata (UTC+05:30,
// no daylight saving). Pure functions: the clock is passed in.
import { z } from "zod";
import { normalizeDiary } from "./health-diary";
import { LANG_META, type Lang } from "./domain";

export const REMINDER_STATUSES = ["PENDING", "DONE", "CANCELLED"] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const reminderCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    dueAt: z.string().datetime({ offset: true }),
    patientId: z.string().min(1).max(40).optional(),
  })
  .strict();
export const reminderPatchSchema = z.object({ status: z.enum(REMINDER_STATUSES) }).strict();

export interface ReminderDTO {
  id: string;
  title: string;
  dueAt: string;
  status: ReminderStatus;
  overdue: boolean;
  patient: { id: string; name: string } | null;
}

const IST_MS = 5.5 * 3600e3;
/** YYYY-MM-DD of `d` in Asia/Kolkata. */
export const istDate = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Instant for a wall-clock date + time in Asia/Kolkata. */
export const istInstant = (ymd: string, hhmm: string) => new Date(`${ymd}T${hhmm}:00+05:30`);

const nfc = (xs: string[]) => xs.map((x) => x.normalize("NFC").toLowerCase());
export const REMINDER_WORDS = {
  cue: nfc(["remind me", "remind", "reminder", "set a reminder", "alarm", "గుర్తు చేయి", "గుర్తుచేయి", "గుర్తు చేయండి", "గుర్తు చెయ్యి", "రిమైండర్", "याद दिलाना", "याद दिला", "याद दिलाओ", "याद दिलाइए", "रिमाइंडर", "रिमाइन्डर"]),
  dayAfter: nfc(["day after tomorrow", "ఎల్లుండి", "परसों"]),
  tomorrow: nfc(["tomorrow", "రేపు", "कल"]),
  today: nfc(["today", "this evening", "ఈరోజు", "ఈ రోజు", "ఇవాళ", "आज"]),
  morning: nfc(["morning", "ఉదయం", "పొద్దున", "सुबह"]),
  afternoon: nfc(["afternoon", "మధ్యాహ్నం", "दोपहर"]),
  evening: nfc(["evening", "సాయంత్రం", "शाम"]),
  night: nfc(["night", "tonight", "రాత్రి", "रात"]),
};

// Words removed from the title (edges only), after the date/time phrases are taken out.
const FILLER = new Set(nfc(["to", "for", "about", "at", "on", "me", "a", "the", "set", "please", "of", "గురించి", "కి", "కు", "పెట్టు", "పెట్టండి", "చేయి", "का", "की", "के", "लिए", "लगाओ", "लगा", "दो", "को", "पर", "बजे"]));

const has = (t: string, words: readonly string[]) =>
  words.some((w) => (/^[\x00-\x7f]+$/.test(w) ? new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(t) : t.includes(w)));

export const mentionsReminder = (raw: string) => has(normalizeDiary(raw), REMINDER_WORDS.cue);

export interface ReminderParse {
  date?: string;
  time?: string;
  title?: string;
  /** Set when no day word was given and the date was chosen from the time (today, or tomorrow if passed). */
  dateAssumed?: boolean;
}

// Time phrases: "4:30 pm", "10 am", "at 9", "9 గంటలకు", "6 बजे", "साढ़े 4 बजे"
const TIME_RE = /(?:at\s+)?(साढ़े\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?|o'?clock|గంటలకు|గంటకు|గంటల|बजे)?/;

export function parseReminderText(raw: string, now: Date): ReminderParse {
  let t = normalizeDiary(raw);
  const out: ReminderParse = {};
  const take = (words: readonly string[]) => {
    for (const w of [...words].sort((a, b) => b.length - a.length)) {
      const re = /^[\x00-\x7f]+$/.test(w) ? new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[^a-z0-9]|$)`) : null;
      if (re ? re.test(t) : t.includes(w)) {
        t = re ? t.replace(re, "$1 ") : t.replace(w, " ");
        return true;
      }
    }
    return false;
  };

  // Part of day first ("tonight" names both a day and a time of day)
  const period = take(REMINDER_WORDS.morning) ? "am" : take(REMINDER_WORDS.afternoon) ? "noon" : take(REMINDER_WORDS.evening) ? "pm" : take(REMINDER_WORDS.night) ? "night" : undefined;

  // Day (longest phrase first: "day after tomorrow" before "tomorrow")
  const today = istDate(now);
  let offset: number | undefined;
  const iso = t.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/);
  if (iso) {
    out.date = iso[0];
    t = t.replace(iso[0], " ");
  } else if (take(REMINDER_WORDS.dayAfter)) offset = 2;
  else if (take(REMINDER_WORDS.tomorrow)) offset = 1;
  else if (take(REMINDER_WORDS.today)) offset = 0;
  if (offset !== undefined) out.date = addDays(today, offset);

  const m = t.match(TIME_RE);
  if (m && (m[3] || m[4] || period || /at\s+\d/.test(m[0]) || m[1])) {
    let h = Number(m[2]);
    let min = m[3] ? Number(m[3]) : m[1] ? 30 : 0;
    const suffix = (m[4] ?? "").replace(/\./g, "");
    if (h <= 23 && min <= 59) {
      if (suffix.startsWith("pm") && h < 12) h += 12;
      else if (suffix.startsWith("am") && h === 12) h = 0;
      else if (!suffix.startsWith("am") && !suffix.startsWith("pm")) {
        if ((period === "pm" || period === "noon") && h < 12 && !(period === "noon" && h >= 11)) h += 12;
        else if (period === "night" && h < 12 && h >= 5) h += 12;
        else if (!period && h >= 1 && h <= 6) h += 12; // "at 5" → 5 pm; shown on the confirmation card
      }
      if (h <= 23) {
        out.time = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
        t = t.replace(m[0], " ");
      }
    }
  }

  if (out.time && !out.date) {
    out.date = istInstant(today, out.time) > now ? today : addDays(today, 1);
    out.dateAssumed = true;
  }

  // Title: what is left, without the reminder cue and filler at the edges, copied from the words said.
  for (const w of [...REMINDER_WORDS.cue].sort((a, b) => b.length - a.length)) t = t.split(w).join(" ");
  const words = t.replace(/[.,!?;:"'()]/g, " ").split(/\s+/).filter(Boolean);
  while (words.length && FILLER.has(words[0])) words.shift();
  while (words.length && FILLER.has(words[words.length - 1])) words.pop();
  // Restore the person's own casing ("ANM", "PHC") word by word.
  const cased = new Map(raw.normalize("NFC").split(/\s+/).map((w) => [normalizeDiary(w).replace(/[.,!?;:"'()]/g, ""), w.replace(/[.,!?;:"'()]/g, "")] as const));
  const title = words.map((w) => cased.get(w) ?? w).join(" ").trim();
  if (title) out.title = title.slice(0, 120);
  return out;
}

/** "19 Dec 2026, 10:00" in Asia/Kolkata whatever the device time zone is. */
export function formatReminderWhen(dueAt: string | Date, lang: Lang): string {
  const d = new Date(dueAt);
  const day = d.toLocaleDateString(LANG_META[lang].bcp47, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  return `${day}, ${new Date(d.getTime() + IST_MS).toISOString().slice(11, 16)}`;
}
