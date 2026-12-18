// Synthetic report fixtures: exercises the same PDF extraction API as the upload path.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";
import { confirmSchema, draftFromText, parseResultLine } from "@/lib/report-extract";

type Expected = { code: string; value: number; unit: string; refLow: number | null; refHigh: number | null };
const directory = path.join(process.cwd(), "samples/reports/parser-regression");
const fixtures = JSON.parse(fs.readFileSync(path.join(directory, "expected.json"), "utf8")) as Record<string, { date: string; rows: Expected[] }>;

describe("lab report column regression", () => {
  it("does not merge the flag and reference range into the unit", () => {
    const line = "Haemoglobin 10.5 g/dL 12.0 - 15.5 Low";
    expect(parseResultLine(line)).toMatchObject({ code: "HGB", value: 10.5, unit: "g/dL", refLow: 12, refHigh: 15.5, sourceLine: line, issues: [] });
    expect(parseResultLine("Haemoglobin 10.5 g/dL12.0–15.5Low")).toMatchObject({ unit: "g/dL", refLow: 12, refHigh: 15.5 });
  });
  it("recognises grouped values and one-sided limits", () => {
    expect(parseResultLine("WBC 7,800 cells/µL 4,000 – 11,000 Normal")).toMatchObject({ value: 7800, unit: "cells/µL", refLow: 4000, refHigh: 11000 });
    expect(parseResultLine("LDL 142 mg/dL Below 100 High")).toMatchObject({ unit: "mg/dL", refLow: null, refHigh: 100, refText: "Below 100" });
    expect(parseResultLine("HDL 52 mg/dL 50 or above Normal")).toMatchObject({ unit: "mg/dL", refLow: 50, refHigh: null, refText: "50 or above" });
    expect(parseResultLine("Free T4 1.1 ng/dL")).toMatchObject({ unit: "ng/dL", refLow: null, refHigh: null });
  });
  it("does not treat a standalone fL unit as a result flag", () => {
    expect(parseResultLine("MCV 76 fL")).toMatchObject({ unit: "fL", refLow: null, refHigh: null });
  });
  for (const [file, expected] of Object.entries(fixtures)) {
    it(`extracts and validates every result in ${file}`, async () => {
      const pdf = await getDocumentProxy(new Uint8Array(fs.readFileSync(path.join(directory, `${file}.pdf`))));
      try {
        const { text } = await extractText(pdf, { mergePages: true });
        const draft = draftFromText(String(text), "PDF_TEXT");
        expect(draft.reportDate).toBe(expected.date);
        expect(draft.rows.map(({ code, value, unit, refLow, refHigh }) => ({ code, value, unit, refLow, refHigh }))).toEqual(expected.rows);
        const rows = draft.rows.map(({ name, code, value, valueText, unit, refLow, refHigh, refText, sourceLine }) => ({ name, code, value, valueText, unit, refLow, refHigh, refText, sourceLine }));
        // The schema rejects future report dates: use an earlier confirmation date
        // if the fixture is run before its fictional date, without changing the extracted date assertion.
        const reportDate = new Date(expected.date) > new Date() ? new Date().toISOString().slice(0, 10) : expected.date;
        const result = confirmSchema.safeParse({
  title: draft.title,
  reportDate,
  rows
});

if (!result.success) {
  console.error(
    JSON.stringify(result.error.issues, null, 2)
  );
}

expect(result.success).toBe(true);
} finally { await pdf.loadingTask.destroy(); }    });
  }
});
