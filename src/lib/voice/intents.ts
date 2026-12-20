// Deterministic, multilingual (English / Hindi / Telugu) intent recognition.
// Pure functions only — no DOM, no network — so it is fully unit-testable and
// safe to use for critical actions. An optional LLM may *propose* an intent for
// unknown utterances, but its output is validated against `intentSchema`.
import { z } from "zod";
import { normalizeDiary, parseMeasurement, parseSymptoms } from "../health-diary";
import { REMINDER_WORDS, mentionsReminder } from "../reminders";
import { VISIT_WORDS, hasVisitContent } from "./visit";
import { CITIES, DEPARTMENTS, LANGS, TEXT_SCALES, containsSensitive, type CityId, type Lang } from "../domain";

export const INTENT_TYPES = [
  "NAVIGATE_DASHBOARD",
  "OPEN_HEALTH_RECORDS",
  "OPEN_SPECIFIC_REPORT",
  "EXPLAIN_REPORT",
  "OPEN_PROFILE",
  "UPDATE_FORM_FIELD",
  "SEARCH_FACILITIES",
  "OPEN_APPOINTMENTS",
  "BOOK_APPOINTMENT", // one sentence: open the form, fill every detail, offer to submit
  "SHOW_HELP",
  "SCROLL_PAGE",
  "GO_BACK",
  "CHANGE_LANGUAGE",
  "CANCEL_ACTION",
  // health diary + timeline (patients)
  "LOG_HEALTH_ENTRY",
  "OPEN_TIMELINE",
  "OPEN_TRENDS",
  "OPEN_CARE_PLAN",
  // care-team roles (doctor / ASHA worker)
  "OPEN_PATIENTS",
  "SELECT_PATIENT", // pick the active patient by list number or name
  "ADD_VISIT", // ASHA home visit (readings + notes), confirmed before saving
  "SET_REMINDER", // reminder for today / tomorrow / day after tomorrow at a time (Asia/Kolkata)
  // safety + fallback
  "BLOCKED_SENSITIVE",
  "UNKNOWN",
] as const;
export type IntentType = (typeof INTENT_TYPES)[number];

export const RECORD_CATEGORIES = ["blood_test", "diabetes", "lipid", "thyroid", "consultation", "prescription", "chest_xray", "bp_log"] as const;
export type RecordCategory = (typeof RECORD_CATEGORIES)[number];

export const FORM_FIELDS = ["city", "preferredLanguage", "textScale", "voiceResponses", "department", "preferredDate", "facility", "notes"] as const;
export type FormField = (typeof FORM_FIELDS)[number];

export const intentSchema = z.object({
  type: z.enum(INTENT_TYPES),
  params: z
    .object({
      category: z.enum(RECORD_CATEGORIES).optional(),
      ordinal: z.union([z.literal("latest"), z.literal("oldest"), z.number().int().min(1).max(20)]).optional(),
      anaphora: z.boolean().optional(), // "it", "this one", "ఇది", "इसे"
      targetLang: z.enum(LANGS).optional(),
      field: z.enum(FORM_FIELDS).optional(),
      value: z.union([z.string().max(300), z.boolean()]).optional(),
      // OPEN_APPOINTMENTS (booking): details said in the same sentence ("book cardiology tomorrow at City Hospital").
      department: z.string().max(40).optional(),
      preferredDate: z.string().max(10).optional(),
      facilityQuery: z.string().max(200).optional(),
      notes: z.string().max(300).optional(),
      submit: z.boolean().optional(), // the person also asked to send the request
      city: z.string().max(40).optional(),
      facilityType: z.enum(["HOSPITAL", "CLINIC", "PHC", "DIAGNOSTIC_LAB", "PHARMACY"]).optional(),
      booking: z.boolean().optional(),
      direction: z.enum(["up", "down", "top", "bottom"]).optional(),
      openHelpPage: z.boolean().optional(),
      reportsOnly: z.boolean().optional(), // "report" (lab/imaging) rather than any record
      register: z.boolean().optional(), // OPEN_PATIENTS: open the registration form
      // LOG_HEALTH_ENTRY: the person's own words. Values are always re-parsed deterministically from
      // this text (src/lib/health-diary.ts) and confirmed on screen; nothing else carries numbers.
      diaryText: z.string().max(300).optional(),
      // ADD_VISIT / SET_REMINDER: likewise the person's own words, parsed deterministically.
      visitText: z.string().max(300).optional(),
      reminderText: z.string().max(300).optional(),
      // SELECT_PATIENT: number on the patient list, or the spoken name (matched, never guessed).
      patientNumber: z.number().int().min(1).max(500).optional(),
      patientQuery: z.string().max(60).optional(),
    })
    .strict()
    .default({}),
});
export type Intent = z.infer<typeof intentSchema>;

// ---------------------------------------------------------------------------
// Normalisation + matching helpers
// ---------------------------------------------------------------------------
export function normalize(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[​‌‍]/g, "") // zero-width joiners vary between STT engines
    .replace(/[.,!?;:"'“”‘’()\[\]{}।॥]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** English terms use word boundaries; Indic terms use substring match (agglutinative suffixes). */
function has(text: string, terms: readonly string[]): boolean {
  return terms.some((t) => {
    const term = t.replace(/[​‌‍]/g, "");
    if (/^[\x00-\x7f]+$/.test(term)) {
      const esc = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(text);
    }
    return text.includes(term);
  });
}

// ---------------------------------------------------------------------------
// Lexicon
// ---------------------------------------------------------------------------
const L = {
  cancel: ["cancel", "stop that", "never mind", "nevermind", "forget it", "abort", "रद्द", "रहने दो", "छोड़ो", "कैंसल", "రద్దు", "వద్దు", "క్యాన్సిల్"],
  explain: ["explain", "what does", "what do", "meaning", "mean", "understand", "simple words", "समझाओ", "समझाइए", "समझा", "समझाएं", "समझाएँ", "मतलब", "బోధించు", "వివరించు", "వివరించండి", "వివరించు", "వివరణ", "అర్థం", "అర్ధం", "చెప్పు ఏంటి"],
  records: ["record", "records", "report", "reports", "health records", "medical records", "documents", "रिकॉर्ड", "रिकार्ड", "रिपोर्ट", "दस्तावेज़", "రికార్డ్", "రికార్డు", "రిపోర్ట్", "రిపోర్టు", "నివేదిక"],
  open: ["open", "show", "display", "view", "see", "go to", "take me", "bring up", "pull up", "load", "खोलो", "खोलें", "खोलिए", "दिखाओ", "दिखाइए", "दिखाएं", "दिखाएँ", "देखना", "ले चलो", "తెరువు", "తెరవండి", "చూపించు", "చూపించండి", "చూపు", "చూడాలి", "ఓపెన్"],
  latest: ["latest", "last", "most recent", "recent", "newest", "new one", "ताज़ा", "ताजा", "नवीनतम", "आख़िरी", "आखिरी", "लेटेस्ट", "सबसे नया", "सबसे नई", "सबसे नए", "నవీనమైన", "తాజా", "లేటెస్ట్", "చివరి", "కొత్త"],
  oldest: ["oldest", "earliest", "first one ever", "पुराना", "सबसे पुराना", "పాత", "పాతది"],
  anaphora: ["it", "this", "that", "this one", "that one", "this report", "the report", "इसे", "इस", "यह", "ये", "उसे", "ఇది", "దీన్ని", "దాన్ని", "ఈ రిపోర్ట్"],
  profile: ["profile", "preferences", "settings", "my details", "account", "प्रोफ़ाइल", "प्रोफाइल", "सेटिंग", "पसंद", "ప్రొఫైల్", "సెట్టింగ్", "సెట్టింగ్స్", "ప్రాధాన్యతలు"],
  dashboard: ["dashboard", "home", "home page", "main page", "डैशबोर्ड", "होम", "मुख्य पेज", "డాష్‌బోర్డ్", "డాష్బోర్డ్", "డ్యాష్‌బోర్డ్", "హోమ్", "ముఖ్య పేజీ"],
  appointments: ["appointment", "appointments", "booking", "book", "schedule", "visit", "अपॉइंटमेंट", "अपोइंटमेंट", "मुलाक़ात", "बुकिंग", "अप्वाइंटमेंट", "अपार्टमेंट", "अपार्टमेन्ट", "अपाइंटमेंट", "अपॉइन्टमेंट", "अपॉइंमेंट", "एपॉइंटमेंट", "अपोइन्टमेन्ट", "అపార్ట్మెంట్", "అపాయింట్‌మెంట్", "అపాయింట్మెంట్", "అపాయింట్‌మెంట్స్", "బుకింగ్"],
  booking: ["book", "booking", "new appointment", "request", "बुक", "बुकिंग", "नया अपॉइंटमेंट", "బుక్", "బుకింగ్", "కొత్త అపాయింట్"],
  facility: ["hospital", "hospitals", "clinic", "clinics", "facility", "facilities", "health centre", "health center", "phc", "pharmacy", "pharmacies", "lab", "labs", "diagnostic", "healthcare services", "health services", "services", "doctor near", "अस्पताल", "हॉस्पिटल", "क्लिनिक", "दवाखाना", "स्वास्थ्य केंद्र", "फार्मेसी", "दवा की दुकान", "లాబ్", "ఆసుపత్రి", "ఆసుపత్ర", "ఆస్పత్రి", "ఆస్పత్ర", "హాస్పిటల్", "హాస్పిటల్స్", "క్లినిక్", "దవాఖానా", "ఆరోగ్య కేంద్రం", "ఫార్మసీ", "మందుల షాపు", "ఆరోగ్య సేవలు"],
  find: ["find", "search", "look for", "near", "nearby", "near me", "in", "खोजो", "खोजें", "ढूंढो", "ढूँढो", "पास", "में", "వెతుకు", "వెతకండి", "దగ్గర", "లో"],
  help: ["help", "what can i do", "what can you do", "how do i", "guide", "commands", "मदद", "सहायता", "क्या कर सकता", "क्या कर सकती", "సహాయం", "హెల్ప్", "ఏమి చేయగలను", "ఏం చేయగలను", "ఏమి చేయగలవు"],
  helpPage: ["help page", "voice guide", "command guide", "open help", "मदद पेज", "సహాయ పేజీ"],
  scrollDown: ["scroll down", "down", "next", "below", "नीचे", "కిందకి", "క్రిందికి", "కిందికి"],
  scrollUp: ["scroll up", "up", "above", "ऊपर", "పైకి"],
  scrollTop: ["top", "to the top", "सबसे ऊपर", "పైభాగం"],
  scrollBottom: ["bottom", "to the bottom", "end of page", "सबसे नीचे", "చివరికి"],
  scroll: ["scroll", "स्क्रॉल", "స్క్రోల్"],
  back: ["go back", "back", "previous page", "पीछे", "वापस जाओ", "वापस", "వెనక్కి", "వెనుకకు", "వెనక్కు"],
  speakLang: ["speak", "talk", "switch", "change language", "language", "reply", "बोलो", "बात करो", "भाषा", "మాట్లాడు", "మాట్లాడండి", "భాష", "మార్చు"],
  set: ["set", "change", "update", "make", "put", "switch", "fill", "enter", "करो", "कर दो", "बदलो", "बदल दो", "सेट", "రాయి", "మార్చు", "మార్చండి", "సెట్", "పెట్టు", "చేయి"],
  cityWord: ["city", "location", "town", "शहर", "नगर", "నగరం", "ఊరు", "సిటీ", "పట్టణం"],
  prefLangWord: ["preferred language", "my language", "default language", "पसंदीदा भाषा", "मेरी भाषा", "ఇష్టమైన భాష", "నా భాష"],
  textSizeWord: ["text size", "font size", "font", "text", "letters", "words bigger", "अक्षर", "फ़ॉन्ट", "అక్షరాలు", "ఫాంట్", "అక్షర పరిమాణం"],
  voiceRespWord: ["voice responses", "voice replies", "speak responses", "आवाज़ में जवाब", "వాయిస్ సమాధానాలు"],
  departmentWord: ["department", "speciality", "specialty", "विभाग", "విభాగం", "డిపార్ట్‌మెంట్"],
  dateWord: ["date", "preferred date", "तारीख", "తేదీ"],
  patients: ["patients", "patient list", "my patients", "मरीज़", "मरीज", "मरीजों", "मरीज़ों", "रोगी", "రోగులు", "రోగుల", "రోగి", "పేషెంట్స్", "పేషెంట్ల", "పేషెంట్"],
  timeline: ["timeline", "health timeline", "history", "health history", "diary", "health diary", "टाइमलाइन", "इतिहास", "डायरी", "हेल्थ डायरी", "టైమ్‌లైన్", "టైమ్లైన్", "చరిత్ర", "డైరీ", "హెల్త్ డైరీ"],
  carePlan: ["care plan", "my tasks", "pending tasks", "follow up", "follow-up", "follow ups", "follow-ups", "referral", "referrals", "to do", "केयर प्लान", "मेरे काम", "फॉलो अप", "फ़ॉलो-अप", "रेफ़रल", "रेफरल", "కేర్ ప్లాన్", "నా పనులు", "ఫాలో అప్", "ఫాలో-అప్", "రెఫరల్", "చేయాల్సినవి"],
  trends: ["trend", "trends", "graph", "graphs", "chart", "charts", "progress", "ट्रेंड", "ग्राफ़", "ग्राफ", "चार्ट", "ట్రెండ్", "ట్రెండ్స్", "గ్రాఫ్", "చార్ట్", "ధోరణి", "ధోరణులు"],
  registerPatient: ["register", "registration", "new patient", "add patient", "enroll", "enrol", "रजिस्टर", "नया मरीज़", "नया मरीज", "नए मरीज", "पंजीकरण", "నమోదు", "రిజిస్టర్", "కొత్త రోగి", "కొత్త పేషెంట్"],
};

const LANG_WORDS: Record<Lang, string[]> = {
  en: ["english", "अंग्रेज़ी", "अंग्रेजी", "इंग्लिश", "ఇంగ్లీష్", "ఆంగ్లం", "ఇంగ్లిష్"],
  hi: ["hindi", "हिंदी", "हिन्दी", "హిందీ"],
  te: ["telugu", "तेलुगु", "तेलगु", "తెలుగు", "తెలుగులో"],
};

const CATEGORY_TERMS: Record<RecordCategory, string[]> = {
  blood_test: ["blood test", "blood report", "cbc", "complete blood count", "hemoglobin", "haemoglobin", "ब्लड टेस्ट", "खून की जांच", "खून की जाँच", "रक्त जांच", "सीबीसी", "బ్లడ్ టెస్ట్", "రక్త పరీక్ష", "రక్తపరీక్ష", "హిమోగ్లోబిన్"],
  diabetes: ["sugar", "glucose", "diabetes", "hba1c", "शुगर", "डायबिटीज़", "डायबिटीज", "मधुमेह", "షుగర్", "చక్కెర", "మధుమేహం", "డయాబెటిస్"],
  lipid: ["lipid", "cholesterol", "ldl", "hdl", "triglyceride", "कोलेस्ट्रॉल", "कोलेस्ट्रोल", "लिपिड", "కొలెస్ట్రాల్", "లిపిడ్"],
  thyroid: ["thyroid", "tsh", "थायरॉइड", "थायराइड", "థైరాయిడ్"],
  consultation: ["consultation", "doctor visit", "visit summary", "doctor's note", "परामर्श", "डॉक्टर की पर्ची", "కన్సల్టేషన్", "డాక్టర్ సందర్శన"],
  prescription: ["prescription", "medicines", "medicine", "medication", "tablets", "प्रिस्क्रिप्शन", "पर्चा", "दवा", "दवाई", "దవాఖానా మందు", "ప్రిస్క్రిప్షన్", "మందులు", "మందు"],
  chest_xray: ["x-ray", "xray", "x ray", "chest", "एक्स-रे", "एक्सरे", "एक्स रे", "ఎక్స్-రే", "ఎక్స్‌రే", "ఎక్స్ రే", "ఛాతీ"],
  bp_log: ["blood pressure", "bp", "बीपी", "ब्लड प्रेशर", "రక్తపోటు", "బీపీ"],
};

const FACILITY_TYPE_TERMS: Record<NonNullable<Intent["params"]["facilityType"]>, string[]> = {
  HOSPITAL: ["hospital", "hospitals", "अस्पताल", "हॉस्पिटल", "ఆసుపత్రి", "ఆసుపత్ర", "ఆస్పత్రి", "ఆస్పత్ర", "హాస్పిటల్"],
  CLINIC: ["clinic", "clinics", "क्लिनिक", "दवाखाना", "క్లినిక్", "దవాఖానా"],
  PHC: ["phc", "primary health", "health centre", "health center", "स्वास्थ्य केंद्र", "ఆరోగ్య కేంద్రం"],
  DIAGNOSTIC_LAB: ["lab", "labs", "diagnostic", "laboratory", "लैब", "जांच केंद्र", "ల్యాబ్", "లాబ్"],
  PHARMACY: ["pharmacy", "pharmacies", "chemist", "medical store", "फार्मेसी", "दवा की दुकान", "ఫార్మసీ", "మందుల షాపు"],
};

const ORDINALS: { n: number; terms: string[] }[] = [
  { n: 1, terms: ["first", "1st", "number one", "पहला", "पहली", "पहले वाला", "మొదటి", "మొదటిది", "ఒకటి", "ఫస్ట్"] },
  { n: 2, terms: ["second", "2nd", "two", "number two", "दूसरा", "दूसरी", "రెండవ", "రెండవది", "రెండో", "రెండు", "సెకండ్"] },
  { n: 3, terms: ["third", "3rd", "three", "number three", "तीसरा", "तीसरी", "మూడవ", "మూడవది", "మూడో", "మూడు"] },
  { n: 4, terms: ["fourth", "4th", "four", "चौथा", "चौथी", "నాలుగవ", "నాలుగు"] },
];

const TEXT_SCALE_TERMS: Record<(typeof TEXT_SCALES)[number], string[]> = {
  xlarge: ["extra large", "very large", "very big", "largest", "बहुत बड़ा", "బాగా పెద్ద", "చాలా పెద్ద"],
  large: ["large", "big", "bigger", "larger", "बड़ा", "बड़े", "పెద్ద"],
  normal: ["normal", "small", "smaller", "default", "regular", "सामान्य", "छोटा", "సాధారణ", "చిన్న"],
};

const DEPARTMENT_TERMS: Record<(typeof DEPARTMENTS)[number], string[]> = {
  "General Medicine": ["general medicine", "general physician", "जनरल", "जनरल मेडिसिन", "సాధారణ వైద్యం", "జనరల్ మెడిసిన్", "జనరల్ ఫిజీషియన్"],
  Cardiology: ["cardiology", "cardiologist", "heart", "cardiac", "हृदय", "दिल", "कार्डियोलॉजी", "कार्डियोलॉजिस्ट", "కార్డియాలజీ", "కార్డియాలజిస్ట్", "కార్డియాలజిస్టు", "కార్డియో", "గుండె"],
  Ophthalmology: ["ophthalmology", "eye", "eyes", "आँख", "आंख", "नेत्र", "కంటి", "కళ్ళు", "కన్ను", "ఆప్తాల్మాలజీ", "ऑप्थैल्मोलॉजी"],
  Orthopaedics: ["orthopaedics", "orthopedics", "ortho", "bone", "bones", "हड्डी", "ఎముక", "ఆర్థోపెడిక్", "ఆర్థోపెడిక్స్", "ऑर्थोपेडिक", "ऑर्थोपेडिक्स"],
  Paediatrics: ["paediatrics", "pediatrics", "pediatrician", "child", "children", "बच्चों", "पीडियाट्रिक", "పిల్లల", "పీడియాట్రిక్స్", "పీడియాట్రిషన్"],
  Gynaecology: ["gynaecology", "gynecology", "gynecologist", "women", "स्त्री रोग", "गायनी", "గైనకాలజీ", "గైనకాలజిస్ట్", "స్త్రీ వైద్య"],
  Dermatology: ["dermatology", "dermatologist", "skin", "त्वचा", "डर्मेटोलॉजी", "చర్మ", "డెర్మటాలజీ", "డెర్మటాలజిస్ట్"],
  ENT: ["ent", "ear nose throat", "ear", "कान", "చెవి"],
  Dental: ["dental", "dentist", "teeth", "tooth", "दांत", "दाँत", "डेंटल", "పళ్ళు", "దంత", "డెంటల్", "డెంటిస్ట్"],
  Diabetology: ["diabetology", "diabetes clinic", "मधुमेह विभाग", "మధుమేహ విభాగం", "డయాబెటాలజీ"],
};

export function findCity(text: string): CityId | undefined {
  const t = normalize(text);
  // Longest alias first so "new delhi" beats "delhi"
  const all = CITIES.flatMap((c) => c.aliases.map((a) => ({ id: c.id, a: normalize(a) }))).sort((x, y) => y.a.length - x.a.length);
  return all.find(({ a }) => has(t, [a]))?.id;
}

export function findLanguageMention(text: string): Lang | undefined {
  const t = normalize(text);
  return (Object.keys(LANG_WORDS) as Lang[]).find((l) => has(t, LANG_WORDS[l]));
}

export function findCategory(t: string): RecordCategory | undefined {
  // Order matters: "blood pressure" must not be read as "blood test"
  const order: RecordCategory[] = ["bp_log", "diabetes", "lipid", "thyroid", "chest_xray", "prescription", "consultation", "blood_test"];
  return order.find((c) => has(t, CATEGORY_TERMS[c]));
}

export function findOrdinal(t: string): "latest" | "oldest" | number | undefined {
  if (has(t, L.latest)) return "latest";
  if (has(t, L.oldest)) return "oldest";
  for (const o of ORDINALS) if (has(t, o.terms)) return o.n;
  return undefined;
}

function findFacilityType(t: string) {
  return (Object.keys(FACILITY_TYPE_TERMS) as (keyof typeof FACILITY_TYPE_TERMS)[]).find((k) => has(t, FACILITY_TYPE_TERMS[k]));
}

function findDepartment(t: string) {
  // "General Medicine కాదు కార్డియాలజిస్ట్", "cardiology not general medicine": ignore the part that is being rejected.
  let u = t;
  const te = u.match(/(కాదు|కాదండి|వద్దు|नहीं|नही|मत)\b|(కాదు|వద్దు|नहीं)/);
  if (te && te.index !== undefined && te.index > 0 && te.index < u.length - 4) u = u.slice(te.index + te[0].length);
  const en = u.match(/\b(?:not|instead of|rather than|and not)\b/);
  if (en && en.index !== undefined && en.index > 0) u = u.slice(0, en.index);
  let best: { k: keyof typeof DEPARTMENT_TERMS; at: number } | undefined;
  for (const k of Object.keys(DEPARTMENT_TERMS) as (keyof typeof DEPARTMENT_TERMS)[]) {
    for (const term of DEPARTMENT_TERMS[k]) {
      if (!has(u, [term])) continue;
      const at = /^[\x00-\x7f]+$/.test(term) ? u.search(new RegExp(`(^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`)) : u.indexOf(term);
      if (!best || at > best.at) best = { k, at };
    }
  }
  return best?.k;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const INDIC_MONTHS = [
  ["జనవరి", "जनवरी"], ["ఫిబ్రవరి", "फरवरी", "फ़रवरी"], ["మార్చి", "मार्च"], ["ఏప్రిల్", "अप्रैल"], ["మే ", "मई"], ["జూన్", "जून"],
  ["జులై", "జూలై", "जुलाई"], ["ఆగస్టు", "ఆగస్ట్", "अगस्त"], ["సెప్టెంబర్", "సెప్టెంబరు", "सितंबर", "सितम्बर"], ["అక్టోబర్", "అక్టోబరు", "अक्टूबर"], ["నవంబర్", "నవంబరు", "नवंबर", "नवम्बर"], ["డిసెంబర్", "డిసెంబరు", "दिसंबर", "दिसम्बर"],
];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function findDate(t: string, now: Date = new Date()): string | undefined {
  const iso = t.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/);
  if (iso) return iso[0];
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const plus = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
  if (has(t, ["day after tomorrow", "परसों", "ఎల్లుండి"])) return fmt(plus(2));
  if (has(t, ["tomorrow", "कल", "రేప"])) return fmt(plus(1));
  if (has(t, ["today", "आज", "ఈరోజు", "ఈ రోజు", "ఇవాళ", "ఈనాడు"])) return fmt(plus(0));
  // "22 december", "december 22", "22nd of december", "21 డిసెంబర్", "21 दिसंबर"
  let mi = MONTHS.findIndex((m) => new RegExp(`\\b${m.slice(0, 3)}[a-z]*\\b`).test(t));
  if (mi < 0) mi = INDIC_MONTHS.findIndex((names) => names.some((n) => t.includes(n)));
  if (mi >= 0) {
    const day = t.match(/\b([0-3]?\d)(?:st|nd|rd|th)?\b/);
    if (day) {
      const d = Number(day[1]);
      if (d >= 1 && d <= 31) {
        let y = now.getFullYear();
        if (new Date(y, mi, d) < plus(0)) y += 1;
        return fmt(new Date(y, mi, d));
      }
    }
  }
  // "monday", "next friday"
  const wi = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w}\\b`).test(t));
  if (wi >= 0) {
    let delta = (wi - now.getDay() + 7) % 7;
    if (delta === 0) delta = 7;
    return fmt(plus(delta));
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Confirmation / choice parsing (used when the assistant is waiting)
// ---------------------------------------------------------------------------
const YES = ["yes", "yeah", "yep", "yup", "sure", "ok", "okay", "confirm", "go ahead", "do it", "correct", "right", "हाँ", "हां", "हा", "जी हाँ", "जी", "ठीक है", "कर दो", "पक्का", "అవును", "ఔను", "సరే", "ఓకే", "చేయి", "చేయండి", "కానివ్వు", "హా"];
const NO = ["no", "nope", "don't", "do not", "not now", "नहीं", "नही", "मत करो", "కాదు", "వద్దు", "లేదు", "చేయకు", "నో"];

export function parseConfirmation(text: string): "yes" | "no" | null {
  const t = normalize(text);
  const n = has(t, NO);
  const y = has(t, YES);
  if (n && !y) return "no";
  if (y && !n) return "yes";
  // "no, don't" / mixed -> treat as NO for safety
  if (y && n) return "no";
  return null;
}

/** Interprets "first", "the second one", "2", "రెండవది", "latest" against a list of n options. */
export function parseChoice(text: string, n: number): number | null {
  const t = normalize(text);
  const digit = t.match(/\b([1-9])\b/);
  if (digit) {
    const i = Number(digit[1]);
    return i >= 1 && i <= n ? i - 1 : null;
  }
  if (has(t, L.latest)) return 0; // options are presented newest first
  if (has(t, L.oldest)) return n - 1;
  for (const o of ORDINALS) if (has(t, o.terms) && o.n <= n) return o.n - 1;
  return null;
}

// ---------------------------------------------------------------------------
// Main recogniser
// ---------------------------------------------------------------------------
export interface RecognizeContext {
  /** Records currently shown on screen (newest first) — enables "open the latest one". */
  hasVisibleRecords?: boolean;
  /** A record is selected/open — enables "explain it". */
  hasSelectedRecord?: boolean;
  /** Which voice-fillable form is on screen, if any. */
  activeForm?: "preferences" | "appointment-request" | null;
  /** Care-team list on screen — enables "open the first patient". */
  hasVisiblePatients?: boolean;
  /** Signed-in role: for doctors / ASHA workers a spoken reading belongs to a visit, not their own diary. */
  role?: "PATIENT" | "DOCTOR" | "ASHA";
  /** A partial visit or reminder is waiting for the missing details. */
  draft?: "visit" | "reminder";
}

// ---------------------------------------------------------------------------
// Patient selection
// ---------------------------------------------------------------------------
const PATIENT_ONE = ["patient", "రోగి", "రోగిని", "పేషెంట్", "पेशेंट", "मरीज़", "मरीज", "मरीज़", "रोगी"].map((x) => x.normalize("NFC"));
const SELECT_VERBS = ["select", "choose", "pick", "switch to", "ఎంచుకో", "ఎంచుకోండి", "సెలెక్ట్", "चुनो", "चुनें", "चुनिए", "सेलेक्ट"];
const SELECT_STOP = new Set(
  ["select", "choose", "pick", "switch", "change", "to", "open", "show", "the", "patient", "patients", "number", "no", "named", "called", "name", "my", "list", "please", "record", "records", "details",
    "ఎంచుకో", "ఎంచుకోండి", "సెలెక్ట్", "మార్చు", "తెరువు", "తెరవండి", "చూపించు", "రోగి", "రోగిని", "పేషెంట్", "నంబర్", "అనే", "పేరు", "గల", "నా",
    "चुनो", "चुनें", "चुनिए", "सेलेक्ट", "बदलो", "खोलो", "दिखाओ", "मरीज़", "मरीज", "रोगी", "पेशेंट", "नंबर", "नाम", "की", "का", "वाली", "वाला", "मेरे", "मेरी", "को"].map((x) => x.normalize("NFC")),
);

/** "select patient 20", "రోగి ౫ తెరువు", "मरीज़ नंबर 12 चुनो", "choose patient Anjali" */
export function parsePatientSelection(raw: string, t: string): { patientNumber?: number; patientQuery?: string } | null {
  if (!has(t, PATIENT_ONE)) return null; // "switch to Hindi" / "change city" are not patient selection
  const digits = normalizeDiary(raw);
  const n = digits.match(/(?:^|[^0-9])(\d{1,3})(?![0-9])/);
  if (n && has(t, PATIENT_ONE)) {
    const num = Number(n[1]);
    if (num >= 1 && num <= 500) return { patientNumber: num };
  }
  if (!has(t, SELECT_VERBS) && !(has(t, PATIENT_ONE) && has(t, ["open", "తెరువు", "खोलो"]))) return null;
  const ord = findOrdinal(t);
  if (typeof ord === "number" && has(t, PATIENT_ONE)) return { patientNumber: ord }; // "open the first patient"
  if (ord !== undefined) return null;
  const words = t.split(" ").filter((w) => w && !SELECT_STOP.has(w.normalize("NFC")) && !/\d/.test(w));
  const q = words.join(" ").trim();
  return q.length >= 2 ? { patientQuery: q.slice(0, 60) } : null;
}

/** "latest report" means a lab/imaging report, while "latest record"/"latest one" means anything. */
function reportsOnly(t: string): boolean {
  return has(t, ["report", "reports", "रिपोर्ट", "రిపోర్ట్", "రిపోర్టు", "నివేదిక"]) && !has(t, ["record", "records", "रिकॉर्ड", "రికార్డ్"]);
}

const FACILITY_WORDS = ["facility", "hospital", "clinic", "centre", "center", "phc", "फैसिलिटी", "अस्पताल", "क्लिनिक", "సౌకర్యం", "ఆసుపత్రి", "హాస్పిటల్", "క్లినిక్", "ఫెసిలిటీ", "ఫెసిలిటి", "ఫాసిలిటీ"];
const SUBMIT_WORDS = ["submit", "send it", "send the request", "send request", "confirm the booking", "confirm booking", "book it", "सबमिट", "भेज दो", "भेजो", "जमा करो", "సబ్మిట్", "సమర్పించు", "సమర్పించండి", "పంపు", "పంపండి", "బుక్ చేసేయ్", "బుక్ చేసేయండి"];

/** Everything about an appointment that can be read from one sentence. */
export function bookingSlots(raw: string, t: string): { department?: string; preferredDate?: string; notes?: string } {
  const out: { department?: string; preferredDate?: string; notes?: string } = {};
  const noteMatch = raw.match(/\b(?:add\s+)?(?:a\s+)?(?:note|notes|reason)\s*(?:is|:|-|to|that)?\s+(.{3,200})$/i);
  if (noteMatch) out.notes = noteMatch[1].trim();
  const dept = findDepartment(noteMatch ? t.slice(0, Math.max(0, t.length - noteMatch[1].length)) : t);
  if (dept) out.department = dept;
  const date = findDate(t);
  if (date) out.preferredDate = date;
  return out;
}

const mk = (type: IntentType, params: Intent["params"] = {}): Intent => ({ type, params });

export function recognize(raw: string, ctx: RecognizeContext = {}): Intent {
  const t = normalize(raw);
  if (!t) return mk("UNKNOWN");

  // 0. Safety first: never handle credentials / national IDs.
  if (containsSensitive(raw)) return mk("BLOCKED_SENSITIVE");

  // 1. Cancel
  if (has(t, L.cancel) && t.split(" ").length <= 5) return mk("CANCEL_ACTION");

  const category = findCategory(t);
  const ordinal = findOrdinal(t);
  const langMention = findLanguageMention(t);
  const city = findCity(t);
  const anaphora = has(t, L.anaphora);

  // 1a. Reminders ("remind me tomorrow at 10 am…") — before readings, since titles often name one.
  if (mentionsReminder(raw) || (ctx.draft === "reminder" && /[0-9०-९౦-౯]/.test(raw)) || (ctx.draft === "reminder" && has(t, [...REMINDER_WORDS.tomorrow, ...REMINDER_WORDS.dayAfter, ...REMINDER_WORDS.today])))
    return mk("SET_REMINDER", { reminderText: raw.trim().slice(0, 300) });

  // 1b. Care team: a home visit. A reading said by a doctor / ASHA worker is about the patient, not them.
  const careRole = ctx.role === "DOCTOR" || ctx.role === "ASHA";
  if (careRole && !has(t, L.explain) && !has(t, L.appointments.filter((a) => a !== "visit"))) {
    const visitWord = has(t, VISIT_WORDS.visit);
    const content = hasVisitContent(raw);
    if ((visitWord && (content || has(t, ["add", "record", "log", "new", "enter", "save", "జోడించు", "నమోదు", "రాయి", "కొత్త", "జోడించండి", "जोड़ो", "दर्ज", "लिखो", "नई", "नया"]))) || (content && (ctx.draft === "visit" || parseMeasurement(raw) !== null)))
      return mk("ADD_VISIT", { visitText: raw.trim().slice(0, 300) });
  }

  // 1c. Care team: pick the active patient by list number or name.
  const sel = parsePatientSelection(raw, t);
  if (sel) return mk("SELECT_PATIENT", sel);

  // 1d. Health diary: a reading with a number ("bp 130 over 85", "शुगर 140"), or symptoms the person
  //     says they have. Warning signs always route here so emergency guidance is given.
  if (!has(t, L.explain)) {
    const m = parseMeasurement(raw);
    const hasNumber = /[0-9०-९౦-౯]/.test(raw);
    const sym = parseSymptoms(raw);
    if ((m && (m.ok || hasNumber)) || (sym.codes.length > 0 && (sym.cued || sym.redFlag) && !has(t, L.records) && !has(t, L.open)))
      return mk("LOG_HEALTH_ENTRY", { diaryText: raw.trim().slice(0, 300) });
  }

  // 2. Explain (before language-change, so "explain it in Telugu" is not a language switch)
  if (has(t, L.explain)) {
    return mk("EXPLAIN_REPORT", { category, ordinal, anaphora: anaphora || (!category && !ordinal), targetLang: langMention, reportsOnly: reportsOnly(t) || undefined });
  }

  // 3. Form fields: "set my city to X", "change preferred language to Hindi", "make text bigger"
  const wantsSet = has(t, L.set);
  if (has(t, L.prefLangWord) && langMention) return mk("UPDATE_FORM_FIELD", { field: "preferredLanguage", value: langMention });
  if (has(t, L.cityWord) && city && (wantsSet || ctx.activeForm === "preferences")) return mk("UPDATE_FORM_FIELD", { field: "city", value: city });
  if (has(t, L.textSizeWord)) {
    const scale = (Object.keys(TEXT_SCALE_TERMS) as (keyof typeof TEXT_SCALE_TERMS)[]).find((k) => has(t, TEXT_SCALE_TERMS[k]));
    if (scale) return mk("UPDATE_FORM_FIELD", { field: "textScale", value: scale });
  }
  if (has(t, L.voiceRespWord)) {
    const off = has(t, ["off", "disable", "stop", "बंद", "ఆపు", "ఆఫ్"]);
    return mk("UPDATE_FORM_FIELD", { field: "voiceResponses", value: !off });
  }
  if (ctx.activeForm === "appointment-request") {
    const slots = bookingSlots(raw, t);
    const wantsFacility = has(t, FACILITY_WORDS) || (has(t, ["select", "choose", "pick", "चुनो", "चुनें", "ఎంచుకో", "ఎంచుకోండి"]) && !slots.department && !slots.preferredDate);
    const searching = has(t, ["find", "search", "near", "nearby", "खोजो", "ढूंढो", "पास", "వెతుకు", "దగ్గర"]);
    const submit = has(t, SUBMIT_WORDS);
    const count = Number(Boolean(slots.department)) + Number(Boolean(slots.preferredDate)) + Number(wantsFacility && !searching) + Number(Boolean(slots.notes));
    // Several details, or "submit": one command does it all (fill → one yes → submit).
    if ((count >= 2 || submit) && !searching) return mk("BOOK_APPOINTMENT", { ...slots, facilityQuery: raw.trim().slice(0, 200), submit: submit || undefined });
    if (slots.notes && !wantsFacility) return mk("UPDATE_FORM_FIELD", { field: "notes", value: slots.notes });
    if (slots.department && !wantsFacility) return mk("UPDATE_FORM_FIELD", { field: "department", value: slots.department });
    if (slots.preferredDate && !wantsFacility) return mk("UPDATE_FORM_FIELD", { field: "preferredDate", value: slots.preferredDate });
    if (wantsFacility && !searching) return mk("UPDATE_FORM_FIELD", { field: "facility", value: raw.trim().slice(0, 200) });
  }

  // 4. Language switch for the conversation
  if (langMention && (has(t, L.speakLang) || t.split(" ").length <= 2)) return mk("CHANGE_LANGUAGE", { targetLang: langMention });

  // 4b. Care-team: patient list / assisted registration
  const englishRegister = has(t, ["register", "enroll", "enrol", "add", "new"]) && has(t, ["patient"]);
  if ((has(t, L.patients) || englishRegister) && !category && !has(t, L.explain)) {
    return mk("OPEN_PATIENTS", { register: has(t, L.registerPatient) || undefined, ordinal: ctx.hasVisiblePatients ? ordinal : undefined });
  }

  // 5. Facilities / services
  const facilityType = findFacilityType(t);
  const mentionsRecords = has(t, L.records);
  const strongFacilitySearch =
    has(t, ["find", "search", "near", "nearby", "near me", "खोजो", "खोजें", "ढूंढो", "ढूँढो", "पास", "వెతుకు", "వెతకండి", "దగ్గర"]) &&
    facilityType !== undefined && facilityType !== "DIAGNOSTIC_LAB";
  if (has(t, L.facility) && !has(t, L.appointments) && (!(mentionsRecords || category) || strongFacilitySearch)) {
    return mk("SEARCH_FACILITIES", { city, facilityType });
  }

  // 6. Appointments
  if (has(t, L.appointments)) {
    const WANT = ["want", "need", "would like", "मेरे लिए", "एक अपॉइंटमेंट", "एक नई", "एक नया", "फॉर्म", "फ़ॉर्म", "फार्म", "form", "ఫారమ్", "ఫారం", "నాకు ఒక", "కొత్త", "चाहिए", "चाहता", "चाहती", "लेना है", "करवाना है", "కావాలి", "కావాలండి", "చేయాలి", "చేయించాలి", "కావాలని"];
    const VIEW = ["show", "open", "view", "list", "see my", "upcoming", "दिखाओ", "दिखाइए", "खोलो", "देखो", "देखना", "చూపించు", "తెరువు", "చూడాలి", "తెరవండి"];
    const slotsNow = bookingSlots(raw, t);
    const booking = has(t, L.booking) || (!has(t, VIEW) && (has(t, WANT) || has(t, FACILITY_WORDS) || Boolean(slotsNow.department || slotsNow.preferredDate)));
    if (booking) {
      const slots = bookingSlots(raw, t);
      const bare = !slots.department && !slots.preferredDate && !slots.notes && !has(t, SUBMIT_WORDS) && !has(t, FACILITY_WORDS) && t.split(" ").length <= 5;
      if (bare) return mk("OPEN_APPOINTMENTS", { booking });
      return mk("BOOK_APPOINTMENT", { ...slots, facilityQuery: raw.trim().slice(0, 200), submit: has(t, SUBMIT_WORDS) || undefined });
    }
    return mk("OPEN_APPOINTMENTS", { booking });
  }

  // 7. Specific record ("open my latest blood test", "open the latest one", "open the second")
  if (category || ((ordinal !== undefined) && (mentionsRecords || ctx.hasVisibleRecords || has(t, ["one", "वाला", "वाली", "वाले"])))) {
    return mk("OPEN_SPECIFIC_REPORT", { category, ordinal, reportsOnly: reportsOnly(t) || undefined });
  }
  if (mentionsRecords && anaphora && ctx.hasSelectedRecord && has(t, L.open)) return mk("OPEN_SPECIFIC_REPORT", { anaphora: true });

  // 7b. Care plan / timeline / trends
  if (has(t, L.carePlan)) return mk("OPEN_CARE_PLAN");
  if (has(t, L.trends)) return mk("OPEN_TRENDS");
  if (has(t, L.timeline)) return mk("OPEN_TIMELINE");

  // 8. Records list
  if (mentionsRecords) return mk("OPEN_HEALTH_RECORDS");

  // 9. Profile / dashboard
  if (has(t, L.profile)) return mk("OPEN_PROFILE");
  if (has(t, L.dashboard)) return mk("NAVIGATE_DASHBOARD");

  // 10. Help
  if (has(t, L.help)) return mk("SHOW_HELP", { openHelpPage: has(t, L.helpPage) });

  // 11. Scroll / back
  if (has(t, L.scroll) || (t.split(" ").length <= 3 && (has(t, L.scrollDown) || has(t, L.scrollUp)))) {
    const direction = has(t, L.scrollTop) ? "top" : has(t, L.scrollBottom) ? "bottom" : has(t, L.scrollUp) ? "up" : "down";
    return mk("SCROLL_PAGE", { direction });
  }
  if (has(t, L.back)) return mk("GO_BACK");

  return mk("UNKNOWN");
}
