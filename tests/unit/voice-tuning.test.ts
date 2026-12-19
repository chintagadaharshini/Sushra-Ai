// R1 tuning examples (NOT the frozen evaluation set in tests/benchmark/eval-commands.ts).
// Rules may be adjusted against these; pure functions only, no database.
import { describe, expect, it } from "vitest";
import { recognize } from "@/lib/voice/intents";
import { mergeVisit, parseVisit, visitBody, visitLines } from "@/lib/voice/visit";
import { matchPatients, nameSkeleton } from "@/lib/voice/names";
import { istDate, parseReminderText } from "@/lib/reminders";

const ASHA = { role: "ASHA" as const, hasVisiblePatients: true };
const NOW = new Date("2026-03-10T14:00:00+05:30"); // 2 pm IST

describe("intent routing (tuning)", () => {
  it.each([
    ["Please add a visit: BP 118/76", "ADD_VISIT"],
    ["visit done, weight 71 kg", "ADD_VISIT"],
    ["బీపీ 128 బై 82", "ADD_VISIT"], // a reading from an ASHA worker is a visit, not her own diary
    ["शुगर 210 है", "ADD_VISIT"],
    ["pick patient 3", "SELECT_PATIENT"],
    ["patient 15", "SELECT_PATIENT"],
    ["రోగి నంబర్ ౧౨", "SELECT_PATIENT"],
    ["मरीज़ 9 खोलो", "SELECT_PATIENT"],
    ["switch to patient Ramesh", "SELECT_PATIENT"],
    ["open the first patient", "SELECT_PATIENT"],
    ["show my patients", "OPEN_PATIENTS"],
    ["remind me at 5 pm to call the PHC", "SET_REMINDER"],
    ["రేపు రిమైండర్ పెట్టు", "SET_REMINDER"],
    ["परसों याद दिलाओ", "SET_REMINDER"],
    ["book an appointment", "OPEN_APPOINTMENTS"],
    ["tell me a joke", "UNKNOWN"],
  ])("%s → %s", (text, type) => {
    expect(recognize(text, ASHA).type).toBe(type);
  });

  it("patients keep their own diary for readings", () => {
    expect(recognize("my bp is 130 over 85", { role: "PATIENT" }).type).toBe("LOG_HEALTH_ENTRY");
  });

  it("a notes-only answer continues an open visit draft", () => {
    expect(recognize("notes advised iron tablets as prescribed", { ...ASHA, draft: "visit" }).type).toBe("ADD_VISIT");
    expect(recognize("notes advised iron tablets as prescribed", ASHA).type).not.toBe("ADD_VISIT");
  });

  it("a time answer continues an open reminder draft", () => {
    expect(recognize("10 am", { ...ASHA, draft: "reminder" }).type).toBe("SET_REMINDER");
  });

  it("name selection extracts the name only", () => {
    expect(recognize("choose patient Kavya Reddy", ASHA).params).toEqual({ patientQuery: "kavya reddy" });
    expect(recognize("సునీత అనే రోగిని ఎంచుకో", ASHA).params).toEqual({ patientQuery: "సునీత" });
  });
});

describe("visit parsing (reuses the diary parser)", () => {
  it("extracts all four parts in any order", () => {
    expect(parseVisit("notes knee pain, weight 64 kg")).toMatchObject({ weightKg: 64, notes: "knee pain" });
    expect(parseVisit("sugar 132 bp 140/92 weight 70")).toMatchObject({ bloodSugar: 132, systolic: 140, diastolic: 92, weightKg: 70 });
  });
  it("normalises Telugu and Devanagari digits", () => {
    expect(parseVisit("బీపీ ౧౩౦ బై ౮౦")).toMatchObject({ systolic: 130, diastolic: 80 });
    expect(parseVisit("वज़न ६२ किलो")).toMatchObject({ weightKg: 62 });
  });
  it("keeps notes verbatim (case preserved)", () => {
    expect(parseVisit("visit, note Referred to PHC on Monday").notes).toBe("Referred to PHC on Monday");
  });
  it("reports missing and implausible values instead of guessing", () => {
    expect(parseVisit("add visit bp").issues).toEqual([{ kind: "BLOOD_PRESSURE", reason: "missing-value" }]);
    expect(parseVisit("bp 400 over 85").issues).toEqual([{ kind: "BLOOD_PRESSURE", reason: "implausible" }]);
    expect(parseVisit("weight 150 pounds").issues).toEqual([{ kind: "WEIGHT", reason: "unit-unknown" }]);
    expect(parseVisit("bp 400 over 85").systolic).toBeUndefined();
  });
  it("never invents notes without a notes cue", () => {
    expect(parseVisit("add visit bp 120/80 she has cough").notes).toBeUndefined();
  });
  it("merges partial answers and validates with the server schema", () => {
    const d = mergeVisit(parseVisit("weight 60 kg"), parseVisit("bp 120/80"));
    expect(d).toMatchObject({ weightKg: 60, systolic: 120, diastolic: 80 });
    expect(visitBody(d)).toEqual({ ok: true, body: { kind: "HOME_VISIT", weightKg: 60, systolic: 120, diastolic: 80 } });
    expect(visitLines(d, "en")).toEqual(["Blood pressure: 120/80 mmHg", "Weight: 60 kg"]);
  });
});

describe("reminder date/time (Asia/Kolkata)", () => {
  it("resolves day words", () => {
    expect(parseReminderText("tomorrow 7 am call ANM", NOW)).toMatchObject({ date: "2026-03-11", time: "07:00", title: "call ANM" });
    expect(parseReminderText("ఎల్లుండి ఉదయం 8 గంటలకు టీకా", NOW)).toMatchObject({ date: "2026-03-12", time: "08:00", title: "టీకా" });
    expect(parseReminderText("आज रात 9 बजे दवा की याद दिलाना", NOW)).toMatchObject({ date: "2026-03-10", time: "21:00" });
  });
  it("handles half past and minutes", () => {
    expect(parseReminderText("कल साढ़े 4 बजे शाम", NOW).time).toBe("16:30");
    expect(parseReminderText("remind me today at 6:45 pm", NOW).time).toBe("18:45");
  });
  it("without a day: today if the time is still ahead, else tomorrow (flagged)", () => {
    expect(parseReminderText("remind me at 5 pm", NOW)).toMatchObject({ date: "2026-03-10", dateAssumed: true });
    expect(parseReminderText("remind me at 9 am", NOW)).toMatchObject({ date: "2026-03-11", dateAssumed: true });
  });
  it("reports a missing time instead of guessing one", () => {
    expect(parseReminderText("remind me tomorrow to visit Kavya", NOW).time).toBeUndefined();
  });
  it("uses IST, not the machine time zone", () => {
    expect(istDate(new Date("2026-03-10T20:00:00Z"))).toBe("2026-03-11");
  });
});

describe("patient name matching never guesses", () => {
  const P = [
    { patientId: "1", fullName: "Sunita Rao" },
    { patientId: "2", fullName: "Sunita Reddy" },
    { patientId: "3", fullName: "Anjali Devi" },
    { patientId: "4", fullName: "Lakshmi Prasanna Gade" },
  ];
  it("matches across scripts", () => {
    expect(nameSkeleton("అంజలి")).toBe(nameSkeleton("Anjali"));
    expect(nameSkeleton("लक्ष्मी")).toBe(nameSkeleton("Lakshmi"));
    expect(matchPatients("అంజలి", P).map((p) => p.patientId)).toEqual(["3"]);
  });
  it("returns every candidate when ambiguous", () => {
    expect(matchPatients("सुनीता", P).map((p) => p.patientId)).toEqual(["1", "2"]);
    expect(matchPatients("sunita reddy", P).map((p) => p.patientId)).toEqual(["2"]);
  });
  it("returns nothing for an unknown name", () => {
    expect(matchPatients("Ramesh", P)).toEqual([]);
  });
});
it("does not select a patient for an empty query", () => {
  const patients = [
    { patientId: "1", fullName: "Lakshmi Devi" },
  ];

  expect(matchPatients("   ", patients)).toEqual([]);
});
