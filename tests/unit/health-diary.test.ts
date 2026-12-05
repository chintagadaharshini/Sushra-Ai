import { describe, expect, it } from "vitest";
import { comparableKey, measurementInputSchema, measurementWarning, parseMeasurement, parseSymptoms } from "@/lib/health-diary";

const ok = (text: string) => {
  const r = parseMeasurement(text);
  if (!r || !r.ok) throw new Error(`not parsed: ${text} → ${JSON.stringify(r)}`);
  return r.measurement;
};

describe("blood pressure (en / hi / te, digits in any script)", () => {
  it.each([
    ["My blood pressure today is 130 over 85", 130, 85],
    ["BP 130/85", 130, 85],
    ["bp is 142 by 92", 142, 92],
    ["मेरा बीपी 130 बटा 85 है", 130, 85],
    ["आज ब्लड प्रेशर १२० पर ८० है", 120, 80],
    ["నా బీపీ 130 బై 85", 130, 85],
    ["ఈరోజు రక్తపోటు ౧౩౦ పై ౮౫", 130, 85],
  ])("%s", (text, s, d) => expect(ok(text)).toEqual({ kind: "BLOOD_PRESSURE", systolic: s, diastolic: d, unit: "mmHg" }));

  it("never guesses: a single number or implausible values are refused", () => {
    expect(parseMeasurement("my bp is 130")).toEqual({ ok: false, kind: "BLOOD_PRESSURE", reason: "missing-value" });
    expect(parseMeasurement("bp 85 over 130")).toMatchObject({ ok: false, reason: "implausible" }); // diastolic > systolic
    expect(parseMeasurement("bp 330 over 85")).toMatchObject({ ok: false, reason: "implausible" });
  });
});

describe("glucose", () => {
  it("reads value, unit and context", () => {
    expect(ok("fasting sugar 126")).toEqual({ kind: "GLUCOSE", value: 126, unit: "mg/dL", context: "FASTING" });
    expect(ok("sugar after food 180")).toMatchObject({ context: "POST_MEAL", value: 180 });
    expect(ok("खाली पेट शुगर 110")).toMatchObject({ context: "FASTING", value: 110 });
    expect(ok("భోజనం తర్వాత షుగర్ 160")).toMatchObject({ context: "POST_MEAL", value: 160 });
    expect(ok("glucose 7.2 mmol")).toMatchObject({ unit: "mmol/L", value: 7.2 });
  });
  it("flags an assumed context and refuses ambiguous or missing numbers", () => {
    expect(parseMeasurement("my sugar is 140")).toMatchObject({ ok: true, contextAssumed: true, measurement: { context: "RANDOM" } });
    expect(parseMeasurement("sugar 140 at 8")).toMatchObject({ ok: false, reason: "missing-value" });
    expect(parseMeasurement("my sugar was high")).toMatchObject({ ok: false, reason: "missing-value" });
    expect(parseMeasurement("sugar 900")).toMatchObject({ ok: false, reason: "implausible" });
  });
});

describe("weight", () => {
  it("reads kg and lb", () => {
    expect(ok("my weight is 62.5 kg")).toEqual({ kind: "WEIGHT", value: 62.5, unit: "kg" });
    expect(ok("वजन 70 किलो")).toEqual({ kind: "WEIGHT", value: 70, unit: "kg" });
    expect(ok("బరువు 58")).toEqual({ kind: "WEIGHT", value: 58, unit: "kg" });
    expect(ok("weight 150 pounds")).toEqual({ kind: "WEIGHT", value: 150, unit: "lb" });
  });
});

describe("not a measurement", () => {
  it.each(["open my records", "explain my latest blood test", "book an appointment"])("%s", (t) => expect(parseMeasurement(t)).toBeNull());
});

describe("server schema mirrors the parser limits", () => {
  it("rejects impossible values even if a client sends them", () => {
    expect(measurementInputSchema.safeParse({ kind: "BLOOD_PRESSURE", systolic: 80, diastolic: 120, unit: "mmHg" }).success).toBe(false);
    expect(measurementInputSchema.safeParse({ kind: "GLUCOSE", value: 2000, unit: "mg/dL", context: "RANDOM" }).success).toBe(false);
    expect(measurementInputSchema.safeParse({ kind: "WEIGHT", value: 62, unit: "kg" }).success).toBe(true);
  });
});

describe("warnings and comparability", () => {
  it("very high or low readings prompt care-seeking guidance", () => {
    expect(measurementWarning({ kind: "BLOOD_PRESSURE", systolic: 185, diastolic: 100, unit: "mmHg" })).toBe(true);
    expect(measurementWarning({ kind: "BLOOD_PRESSURE", systolic: 128, diastolic: 82, unit: "mmHg" })).toBe(false);
    expect(measurementWarning({ kind: "GLUCOSE", value: 3.5, unit: "mmol/L", context: "FASTING" })).toBe(true);
  });
  it("fasting and after-food glucose are never compared with each other", () => {
    expect(comparableKey({ kind: "GLUCOSE", unit: "mg/dL", context: "FASTING" })).not.toBe(comparableKey({ kind: "GLUCOSE", unit: "mg/dL", context: "POST_MEAL" }));
    expect(comparableKey({ kind: "WEIGHT", unit: "kg" })).not.toBe(comparableKey({ kind: "WEIGHT", unit: "lb" }));
  });
});

describe("symptoms", () => {
  it("recognises symptoms in three languages", () => {
    expect(parseSymptoms("I have fever and headache since yesterday").codes).toEqual(["FEVER", "HEADACHE"]);
    expect(parseSymptoms("मुझे खांसी और बुखार है").codes.sort()).toEqual(["COUGH", "FEVER"]);
    expect(parseSymptoms("నాకు జ్వరం మరియు దగ్గు ఉంది").codes.sort()).toEqual(["COUGH", "FEVER"]);
  });
  it("flags warning signs", () => {
    expect(parseSymptoms("I have chest pain").redFlag).toBe(true);
    expect(parseSymptoms("सांस लेने में तकलीफ़ है").redFlag).toBe(true);
    expect(parseSymptoms("నాకు ఛాతీ నొప్పి ఉంది").redFlag).toBe(true);
    expect(parseSymptoms("I have a mild cough").redFlag).toBe(false);
  });
});
