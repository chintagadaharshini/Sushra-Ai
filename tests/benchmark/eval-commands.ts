// FROZEN EVALUATION SET — R1 voice benchmark (40 commands: 14 English, 13 Telugu, 13 Hindi).
// Do NOT edit these cases to make the recogniser pass, and do not copy them into the rules.
// Rules are tuned only against tests/unit/voice-tuning.test.ts (different sentences).
// Frozen: 2026-12-18 (before any R1 rule changes; baseline measured against tag sushra-prehack-20261215).
//
// All patient names are fictional. Context: an ASHA worker on her patient list.

export type ExpectedSlots = {
  patientNumber?: number;
  patientQuery?: string;
  systolic?: number;
  diastolic?: number;
  weightKg?: number;
  glucose?: number;
  hasNotes?: boolean;
  /** 0 = today, 1 = tomorrow, 2 = day after tomorrow (Asia/Kolkata) */
  dayOffset?: number;
  /** 24-hour HH:MM */
  time?: string;
  hasTitle?: boolean;
};

export interface EvalCase {
  id: string;
  lang: "en" | "te" | "hi";
  text: string;
  intent: string;
  slots?: ExpectedSlots;
}

export const EVAL_CASES: readonly EvalCase[] = Object.freeze([
  // ---------------- English (14) ----------------
  { id: "en-01", lang: "en", text: "Open my patient list", intent: "OPEN_PATIENTS" },
  { id: "en-02", lang: "en", text: "Show health records", intent: "OPEN_HEALTH_RECORDS" },
  { id: "en-03", lang: "en", text: "Select patient 20", intent: "SELECT_PATIENT", slots: { patientNumber: 20 } },
  { id: "en-04", lang: "en", text: "Open patient number 7", intent: "SELECT_PATIENT", slots: { patientNumber: 7 } },
  { id: "en-05", lang: "en", text: "Choose patient Anjali", intent: "SELECT_PATIENT", slots: { patientQuery: "anjali" } },
  { id: "en-06", lang: "en", text: "Add visit BP 130 over 85 weight 62 kg sugar 140", intent: "ADD_VISIT", slots: { systolic: 130, diastolic: 85, weightKg: 62, glucose: 140 } },
  { id: "en-07", lang: "en", text: "Record a home visit, blood pressure 124/80, note mild cough since two days", intent: "ADD_VISIT", slots: { systolic: 124, diastolic: 80, hasNotes: true } },
  { id: "en-08", lang: "en", text: "New visit: weight 58 kilos", intent: "ADD_VISIT", slots: { weightKg: 58 } },
  { id: "en-09", lang: "en", text: "Log a visit for this patient, sugar 180, notes advised to rest", intent: "ADD_VISIT", slots: { glucose: 180, hasNotes: true } },
  { id: "en-10", lang: "en", text: "Remind me tomorrow at 10 am to check her BP", intent: "SET_REMINDER", slots: { dayOffset: 1, time: "10:00", hasTitle: true } },
  { id: "en-11", lang: "en", text: "Set a reminder for day after tomorrow at 4:30 pm for follow up visit", intent: "SET_REMINDER", slots: { dayOffset: 2, time: "16:30", hasTitle: true } },
  { id: "en-12", lang: "en", text: "Reminder today 6 pm vaccination", intent: "SET_REMINDER", slots: { dayOffset: 0, time: "18:00", hasTitle: true } },
  { id: "en-13", lang: "en", text: "What's the weather like", intent: "UNKNOWN" },
  { id: "en-14", lang: "en", text: "Play some music", intent: "UNKNOWN" },

  // ---------------- Telugu (13) ----------------
  { id: "te-01", lang: "te", text: "నా రోగులను చూపించు", intent: "OPEN_PATIENTS" },
  { id: "te-02", lang: "te", text: "హెల్త్ రికార్డ్స్ చూపించు", intent: "OPEN_HEALTH_RECORDS" },
  { id: "te-03", lang: "te", text: "రోగి నంబర్ 20 ఎంచుకో", intent: "SELECT_PATIENT", slots: { patientNumber: 20 } },
  { id: "te-04", lang: "te", text: "రోగి ౫ తెరువు", intent: "SELECT_PATIENT", slots: { patientNumber: 5 } },
  { id: "te-05", lang: "te", text: "విజిట్ జోడించు బీపీ 130 బై 85 బరువు 60 కిలోలు", intent: "ADD_VISIT", slots: { systolic: 130, diastolic: 85, weightKg: 60 } },
  { id: "te-06", lang: "te", text: "ఇంటి సందర్శన నమోదు చేయి షుగర్ ౧౫౦", intent: "ADD_VISIT", slots: { glucose: 150 } },
  { id: "te-07", lang: "te", text: "విజిట్ బీపీ 140 పై 90 నోట్స్ తలనొప్పి ఉంది", intent: "ADD_VISIT", slots: { systolic: 140, diastolic: 90, hasNotes: true } },
  { id: "te-08", lang: "te", text: "బరువు 55 కిలోలు విజిట్ లో రాయి", intent: "ADD_VISIT", slots: { weightKg: 55 } },
  { id: "te-09", lang: "te", text: "రేపు ఉదయం 9 గంటలకు బీపీ చెక్ గురించి గుర్తు చేయి", intent: "SET_REMINDER", slots: { dayOffset: 1, time: "09:00", hasTitle: true } },
  { id: "te-10", lang: "te", text: "ఎల్లుండి సాయంత్రం 5 గంటలకు ఫాలో అప్ రిమైండర్ పెట్టు", intent: "SET_REMINDER", slots: { dayOffset: 2, time: "17:00", hasTitle: true } },
  { id: "te-11", lang: "te", text: "ఈరోజు మధ్యాహ్నం 3 గంటలకు టీకా గురించి గుర్తు చేయి", intent: "SET_REMINDER", slots: { dayOffset: 0, time: "15:00", hasTitle: true } },
  { id: "te-12", lang: "te", text: "ఈ రోజు వాతావరణం ఎలా ఉంది", intent: "UNKNOWN" },
  { id: "te-13", lang: "te", text: "పాట పెట్టు", intent: "UNKNOWN" },

  // ---------------- Hindi (13) ----------------
  { id: "hi-01", lang: "hi", text: "मेरे मरीज़ दिखाओ", intent: "OPEN_PATIENTS" },
  { id: "hi-02", lang: "hi", text: "हेल्थ रिकॉर्ड दिखाओ", intent: "OPEN_HEALTH_RECORDS" },
  { id: "hi-03", lang: "hi", text: "मरीज़ नंबर 12 चुनो", intent: "SELECT_PATIENT", slots: { patientNumber: 12 } },
  { id: "hi-04", lang: "hi", text: "मरीज़ २० खोलो", intent: "SELECT_PATIENT", slots: { patientNumber: 20 } },
  { id: "hi-05", lang: "hi", text: "सुनीता नाम की मरीज़ चुनो", intent: "SELECT_PATIENT", slots: { patientQuery: "सुनीता" } },
  { id: "hi-06", lang: "hi", text: "विज़िट जोड़ो बीपी 120 बटा 80 वज़न 65 किलो", intent: "ADD_VISIT", slots: { systolic: 120, diastolic: 80, weightKg: 65 } },
  { id: "hi-07", lang: "hi", text: "घर की विज़िट दर्ज करो शुगर १६०", intent: "ADD_VISIT", slots: { glucose: 160 } },
  { id: "hi-08", lang: "hi", text: "विज़िट बीपी 150 पर 95 नोट चक्कर आ रहे हैं", intent: "ADD_VISIT", slots: { systolic: 150, diastolic: 95, hasNotes: true } },
  { id: "hi-09", lang: "hi", text: "कल सुबह 10 बजे बीपी जांच की याद दिलाना", intent: "SET_REMINDER", slots: { dayOffset: 1, time: "10:00", hasTitle: true } },
  { id: "hi-10", lang: "hi", text: "परसों शाम 6 बजे फॉलो अप का रिमाइंडर लगाओ", intent: "SET_REMINDER", slots: { dayOffset: 2, time: "18:00", hasTitle: true } },
  { id: "hi-11", lang: "hi", text: "आज दोपहर 2 बजे टीकाकरण का रिमाइंडर", intent: "SET_REMINDER", slots: { dayOffset: 0, time: "14:00", hasTitle: true } },
  { id: "hi-12", lang: "hi", text: "आज मौसम कैसा है", intent: "UNKNOWN" },
  { id: "hi-13", lang: "hi", text: "गाना बजाओ", intent: "UNKNOWN" },
]);

/** Fixed clock for the benchmark: 18 Dec 2026, 08:00 Asia/Kolkata. */
export const EVAL_NOW = new Date("2026-12-18T08:00:00+05:30");
