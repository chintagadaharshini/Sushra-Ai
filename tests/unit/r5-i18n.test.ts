// R5: every interface string exists in English, Hindi and Telugu, and no screen has hard-coded English.
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/lib/i18n/messages";
import { translate, translateText } from "@/lib/i18n/translate";
import { DEPARTMENTS, FACILITY_TYPE_LABEL, RECORD_TYPE_LABEL, ROLE_LABEL } from "@/lib/domain";
import { BARRIER_LABEL, STATUS_LABEL, TASK_TYPE_LABEL } from "@/lib/care-tasks";
import { ACTIVITY_LABEL } from "@/lib/activity";
import { recognize } from "@/lib/voice/intents";
import { ONBOARDING_STEPS } from "@/components/app/onboarding";

const entries = Object.entries(MESSAGES) as [string, readonly [string, string]][];
const slots = (s: string) => (s.match(/\{\d\}/g) ?? []).sort().join();

describe("dictionary", () => {
  it("keeps every placeholder in both translations", () => {
    for (const [en, [hi, te]] of entries) {
      expect(slots(hi), en).toBe(slots(en));
      expect(slots(te), en).toBe(slots(en));
    }
  });
  it("uses the right script for each language", () => {
    for (const [en, [hi, te]] of entries) {
      expect(/[\u0C00-\u0C7F]/.test(hi), `Telugu letters in the Hindi text of: ${en}`.slice(0, 120)).toBe(en.includes("तె") || en.includes("తె"));
      expect(/[\u0900-\u0963\u0966-\u097F]/.test(te), `Hindi letters in the Telugu text of: ${en}`.slice(0, 120)).toBe(en.includes("हिं"));
      const words = en.replace(/\{\d\}/g, "").match(/[A-Za-z]{3,}/g) ?? [];
      if (words.length >= 3 && !/^(Safari|Firefox)/.test(en)) {
        expect(hi, en).toMatch(/[\u0900-\u097F]/);
        expect(te, en).toMatch(/[\u0C00-\u0C7F]/);
      }
    }
  });
  it("covers every label that reaches the screen as data", () => {
    const labels = [ROLE_LABEL, RECORD_TYPE_LABEL, FACILITY_TYPE_LABEL, TASK_TYPE_LABEL, STATUS_LABEL, BARRIER_LABEL, ACTIVITY_LABEL].flatMap((m) => Object.values(m) as string[]);
    const missing = [...labels, ...DEPARTMENTS].filter((l) => l !== "ASHA" && translateText("te", l) === l);
    expect(missing).toEqual([]);
  });
});

describe("translateText", () => {
  it("translates server messages with a variable part", () => {
    expect(translateText("te", "Too many requests. Please wait 30 seconds and try again.")).toBe("చాలా ప్రయత్నాలు జరిగాయి. 30 సెకన్లు ఆగి మళ్ళీ ప్రయత్నించండి.");
    expect(translateText("hi", "This account is registered as Patient. Choose the “Patient” tab to sign in.")).toContain("मरीज़");
  });
  it("never changes clinical text or names", () => {
    for (const note of ["Take one tablet after food for 4 weeks", "Dr. Srinivas", "Krishna General Hospital"]) expect(translateText("te", note)).toBe(note);
  });
  it("returns English unchanged", () => expect(translate("en", "Step {0} of {1}", 2, 5)).toBe("Step 2 of 5"));
});

it("the assistant understands every example command in all three languages", () => {
  const examples = ["Show my health records", "Show me my latest blood test report", "Explain my medical report", "Find hospitals near Visakhapatnam", "Change my preferred city to Hyderabad", "Set my city to Visakhapatnam", "Open my patients", "Open the latest one", "Open appointment booking", "My blood pressure today is 130 over 85", "My fasting sugar is 110", "I have fever and cough", "Add visit BP 130 over 85 weight 60 kg", "Select patient 12", "Register a new patient", "Remind me tomorrow at 10 am to check BP"] as const;
  const wrong: string[] = [];
  for (const en of examples) {
    const ctx = { hasVisibleRecords: true };
    const want = recognize(en, ctx);
    if (want.type === "UNKNOWN") wrong.push(en);
    for (const lang of ["hi", "te"] as const) {
      const got = recognize(translate(lang, en), ctx);
      for (const p of ["city", "field", "value", "category", "ordinal", "number", "patientNumber"]) if (got.type !== want.type || String((got.params as Record<string, unknown>)[p] ?? "") !== String((want.params as Record<string, unknown>)[p] ?? "")) wrong.push(`${lang} "${translate(lang, en)}": ${got.type} ${JSON.stringify(got.params)} instead of ${want.type} ${JSON.stringify(want.params)}`);
    }
  }
  expect([...new Set(wrong)]).toEqual([]);
});

it("the introduction has at most five steps for every role", () => {
  for (const steps of Object.values(ONBOARDING_STEPS)) {
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.length).toBeLessThanOrEqual(5);
  }
});

it("no screen has hard-coded English", () => {
  // Brand, format and official site names stay as they are in every language.
  const allowed = new Set(["Sushra AI", "English", "తెలుగు · हिन्दी · English", "ABDM / ABHA", "abha.abdm.gov.in", "abdm.gov.in", "· Alt+V", "FHIR R4 JSON", "mmol/L", "mmHg"]);
  const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith(".tsx") ? [path.join(dir, e.name)] : []));
  const found: string[] = [];
  for (const file of files(path.resolve("src"))) {
    const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const report = (text: string) => { if (/[A-Za-z]{3,}/.test(text) && !allowed.has(text.trim())) found.push(`${path.relative("src", file)}: ${text.trim()}`); };
    const literal = (n: ts.Expression): void => {
      if (ts.isConditionalExpression(n)) { literal(n.whenTrue); literal(n.whenFalse); }
      else if (ts.isBinaryExpression(n)) literal(n.right);
      else if (ts.isStringLiteralLike(n)) report(n.text);
      else if (ts.isTemplateExpression(n)) report(n.head.text + n.templateSpans.map((s) => s.literal.text).join(" "));
    };
    const visit = (n: ts.Node): void => {
      if (ts.isJsxText(n)) report(n.text);
      if (ts.isJsxAttribute(n) && /^(aria-label|placeholder|title|alt|label|subtitle|hint)$/.test(n.name.getText()) && n.initializer) {
        if (ts.isStringLiteral(n.initializer)) report(n.initializer.text);
        else if (ts.isJsxExpression(n.initializer) && n.initializer.expression && ts.isStringLiteralLike(n.initializer.expression)) report(n.initializer.expression.text);
      }
      if (ts.isJsxExpression(n) && n.expression && !ts.isJsxAttribute(n.parent)) literal(n.expression);
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  expect(found).toEqual([]);
});
