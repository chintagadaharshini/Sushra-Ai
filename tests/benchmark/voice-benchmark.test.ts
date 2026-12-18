// R1 voice benchmark: intent accuracy (per language) and slot accuracy, reported separately.
// Run in isolation (no database): npx vitest run --config vitest.benchmark.config.mts
import { afterAll, describe, expect, it } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";
import { recognize, type RecognizeContext } from "@/lib/voice/intents";
import { EVAL_CASES, EVAL_NOW, type EvalCase, type ExpectedSlots } from "./eval-commands";

const CTX = { role: "ASHA", hasVisiblePatients: true } as RecognizeContext;

type Mod = Record<string, (...a: unknown[]) => unknown>;
async function optional(path: string): Promise<Mod | null> {
  try {
    return (await import(/* @vite-ignore */ path)) as Mod;
  } catch {
    return null; // module not implemented yet (baseline run)
  }
}

const IST_DAY = (d: Date) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);

async function actualSlots(c: EvalCase, intent: { type: string; params?: Record<string, unknown> }): Promise<ExpectedSlots> {
  const p = intent.params ?? {};
  const out: ExpectedSlots = {};
  if (typeof p.patientNumber === "number") out.patientNumber = p.patientNumber;
  if (typeof p.patientQuery === "string") out.patientQuery = p.patientQuery;
  if (typeof p.visitText === "string") {
    const visit = await optional("@/lib/voice/visit");
    const v = visit?.parseVisit?.(p.visitText) as { systolic?: number; diastolic?: number; weightKg?: number; bloodSugar?: number; notes?: string } | undefined;
    if (v) Object.assign(out, { systolic: v.systolic, diastolic: v.diastolic, weightKg: v.weightKg, glucose: v.bloodSugar, hasNotes: Boolean(v.notes) });
  }
  if (typeof p.reminderText === "string") {
    const rem = await optional("@/lib/reminders");
    const r = rem?.parseReminderText?.(p.reminderText, EVAL_NOW) as { date?: string; time?: string; title?: string } | undefined;
    if (r) {
      if (r.date) out.dayOffset = Math.round((+new Date(`${r.date}T00:00:00Z`) - +new Date(`${IST_DAY(EVAL_NOW)}T00:00:00Z`)) / 864e5);
      out.time = r.time;
      out.hasTitle = Boolean(r.title);
    }
  }
  return out;
}

function slotEqual(key: keyof ExpectedSlots, expected: unknown, actual: unknown): boolean {
  if (key === "patientQuery") return typeof actual === "string" && actual.normalize("NFC").toLowerCase().includes(String(expected).normalize("NFC").toLowerCase());
  return expected === actual;
}

type Row = { id: string; lang: string; text: string; expected: string; got: string; intentOk: boolean; slotsTotal: number; slotsOk: number; slotMiss: string[] };
const rows: Row[] = [];

describe("R1 voice benchmark (frozen evaluation set)", () => {
  it("has 40 commands: 14 English, 13 Telugu, 13 Hindi", () => {
    expect(EVAL_CASES.length).toBe(40);
    expect(EVAL_CASES.filter((c) => c.lang === "en").length).toBe(14);
    expect(EVAL_CASES.filter((c) => c.lang === "te").length).toBe(13);
    expect(EVAL_CASES.filter((c) => c.lang === "hi").length).toBe(13);
  });

  it("evaluates every command", async () => {
    for (const c of EVAL_CASES) {
      const intent = recognize(c.text, CTX) as { type: string; params?: Record<string, unknown> };
      const slots = await actualSlots(c, intent);
      const keys = Object.keys(c.slots ?? {}) as (keyof ExpectedSlots)[];
      const miss = keys.filter((k) => !slotEqual(k, c.slots![k], slots[k])).map((k) => `${k}: want ${c.slots![k]} got ${slots[k]}`);
      rows.push({ id: c.id, lang: c.lang, text: c.text, expected: c.intent, got: intent.type, intentOk: intent.type === c.intent, slotsTotal: keys.length, slotsOk: keys.length - miss.length, slotMiss: miss });
    }
    expect(rows.length).toBe(40);
  });

  it("meets the ≥85% overall intent accuracy target", () => {
    const acc = rows.filter((r) => r.intentOk).length / rows.length;
    expect(acc).toBeGreaterThanOrEqual(0.85);
  });

  it("meets the ≥85% slot accuracy target", () => {
    const total = rows.reduce((s, r) => s + r.slotsTotal, 0);
    const ok = rows.reduce((s, r) => s + r.slotsOk, 0);
    expect(ok / total).toBeGreaterThanOrEqual(0.85);
  });
});

afterAll(() => {
  const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "n/a");
  const by = (lang?: string) => rows.filter((r) => !lang || r.lang === lang);
  const lines: string[] = ["R1 voice benchmark", "lang  intent-acc          slot-acc"];
  for (const lang of ["en", "te", "hi", undefined]) {
    const r = by(lang);
    const st = r.reduce((s, x) => s + x.slotsTotal, 0), so = r.reduce((s, x) => s + x.slotsOk, 0);
    lines.push(`${(lang ?? "ALL").padEnd(5)} ${`${r.filter((x) => x.intentOk).length}/${r.length} ${pct(r.filter((x) => x.intentOk).length, r.length)}`.padEnd(19)} ${so}/${st} ${pct(so, st)}`);
  }
  const fails = rows.filter((r) => !r.intentOk || r.slotMiss.length);
  if (fails.length) lines.push("", "Failures:", ...fails.map((f) => `  ${f.id} [${f.expected} → ${f.got}] ${f.slotMiss.join("; ")}`));
  const report = lines.join("\n");
  console.log(`\n${report}\n`);
  try {
    mkdirSync("tests/benchmark/results", { recursive: true });
    writeFileSync(`tests/benchmark/results/${process.env.BENCH_LABEL ?? "latest"}.txt`, report + "\n");
  } catch {
    /* report file is optional */
  }
});
