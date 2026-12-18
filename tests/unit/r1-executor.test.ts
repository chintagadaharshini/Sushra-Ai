// R1 executor flows: patient selection, voice visits, reminders. The API is stubbed so every write is
// counted: nothing may be written before an explicit yes, and a yes writes exactly once.
import { describe, expect, it, vi } from "vitest";
import { handleUtterance, type CarePatientRef, type ExecDeps } from "@/lib/voice/executor";
import type { ConversationContext } from "@/lib/voice/store";
import type { Lang, Role } from "@/lib/domain";

const PATIENTS: CarePatientRef[] = [
  { patientId: "p1", fullName: "Lakshmi Devi Konda", number: 1, city: "Vijayawada" },
  { patientId: "p2", fullName: "Sunita Rao", number: 2, city: "Gollapudi" },
  { patientId: "p3", fullName: "Sunita Reddy", number: 3, city: "Gollapudi" },
  ...Array.from({ length: 17 }, (_, i) => ({ patientId: `px${i + 4}`, fullName: `Patient${String.fromCharCode(65 + i)} Test`, number: i + 4 })),
];
const NOW = new Date("2026-12-18T08:00:00+05:30").getTime();

function harness(opts: { role?: Role; lang?: Lang; path?: string; saveFails?: boolean; verifyFails?: boolean } = {}) {
  let path = opts.path ?? "/patients";
  let ctx: ConversationContext = { visibleRecordIds: [] };
  const saveVisit = vi.fn(async (_id: string, _b: Record<string, unknown>) => {
    if (opts.saveFails) throw new Error("HTTP_500");
    return { id: `rec-${saveVisit.mock.calls.length}` };
  });
  const saveReminder = vi.fn(async (_r: { title: string; dueAt: string; patientId?: string }) => ({ id: "rem-1" }));
  const verifySaved = vi.fn(async () => !opts.verifyFails);
  const audits: string[] = [];
  const deps: ExecDeps = {
    lang: opts.lang ?? "en",
    role: () => opts.role ?? "ASHA",
    get ctx() { return ctx; },
    setCtx: (p) => { ctx = { ...ctx, ...p }; },
    setLang: () => {},
    pathname: () => path,
    navigate: (p) => { path = p.split("?")[0]; },
    back: () => {},
    waitFor: async (pred) => pred(),
    scroll: () => "moved",
    forms: { get: () => undefined },
    facilityResult: () => undefined,
    api: { listRecords: async () => [], explain: vi.fn(), audit: (a, o) => { audits.push(`${a}:${o}`); }, listPatients: async () => PATIENTS, saveVisit, saveReminder, verifySaved },
    now: () => NOW,
  };
  return { deps, saveVisit, saveReminder, verifySaved, audits, get path() { return path; }, set path(p: string) { path = p; }, get ctx() { return ctx; } };
}

describe("SELECT_PATIENT", () => {
  it("selects patient 20 by number and opens her page", async () => {
    const h = harness();
    const r = await handleUtterance("select patient 20", h.deps);
    expect(r.tone).toBe("success");
    expect(h.path).toBe("/patients/px20");
    expect(h.ctx.activePatient).toEqual({ id: "px20", name: "PatientQ Test", number: 20 });
  });
  it("Telugu digits", async () => {
    const h = harness({ lang: "te" });
    await handleUtterance("రోగి ౨ ఎంచుకో", h.deps);
    expect(h.ctx.activePatient?.id).toBe("p2");
  });
  it("ambiguous name → numbered choice, never a guess", async () => {
    const h = harness({ lang: "hi" });
    const r = await handleUtterance("सुनीता नाम की मरीज़ चुनो", h.deps);
    expect(r.pending?.kind).toBe("choose");
    expect(h.ctx.activePatient).toBeUndefined();
    expect(h.path).toBe("/patients");
    await handleUtterance("2", h.deps);
    expect(h.ctx.activePatient?.id).toBe("p3");
  });
  it("unknown name or number selects nobody", async () => {
    const h = harness();
    expect((await handleUtterance("choose patient Ramesh", h.deps)).tone).toBe("warning");
    expect((await handleUtterance("select patient 99", h.deps)).tone).toBe("warning");
    expect(h.ctx.activePatient).toBeUndefined();
  });
  it("is refused for patients", async () => {
    const h = harness({ role: "PATIENT" });
    expect((await handleUtterance("select patient 2", h.deps)).tone).toBe("warning");
    expect(h.ctx.activePatient).toBeUndefined();
  });
});

describe("ADD_VISIT", () => {
  it("zero writes before confirmation; yes saves exactly once and verifies", async () => {
    const h = harness();
    await handleUtterance("select patient 20", h.deps);
    const r = await handleUtterance("add visit BP 130 over 85 weight 62 kg sugar 140 notes advised rest", h.deps);
    expect(r.pending?.kind).toBe("confirm");
    expect(h.saveVisit).not.toHaveBeenCalled();
    const yes = await handleUtterance("yes", h.deps);
    expect(yes.tone).toBe("success");
    expect(h.saveVisit).toHaveBeenCalledTimes(1);
    expect(h.saveVisit).toHaveBeenCalledWith("px20", { kind: "HOME_VISIT", systolic: 130, diastolic: 85, weightKg: 62, bloodSugar: 140, notes: "advised rest" });
    expect(h.verifySaved).toHaveBeenCalledWith("record", "rec-1");
    await handleUtterance("yes", h.deps); // a repeated yes has nothing left to save
    expect(h.saveVisit).toHaveBeenCalledTimes(1);
  });
  it("no saves nothing", async () => {
    const h = harness({ lang: "te" });
    await handleUtterance("రోగి నంబర్ 5 ఎంచుకో", h.deps);
    await handleUtterance("విజిట్ బీపీ 140 పై 90", h.deps);
    const r = await handleUtterance("వద్దు", h.deps);
    expect(r.intent).toBe("CANCEL_ACTION");
    expect(h.saveVisit).not.toHaveBeenCalled();
    expect(h.ctx.pending).toBeUndefined();
  });
  it("asks for a patient first and records nothing", async () => {
    const h = harness();
    const r = await handleUtterance("add visit weight 60 kg", h.deps);
    expect(r.tone).toBe("warning");
    expect(r.pending).toBeUndefined();
    expect(h.ctx.visitDraft).toBeUndefined();
  });
  it("uses the open patient page as the active patient", async () => {
    const h = harness({ path: "/patients/p2" });
    const r = await handleUtterance("add visit weight 60 kg", h.deps);
    expect(r.pending?.kind === "confirm" && r.pending.visit?.patientId).toBe("p2");
  });
  it("partial draft → clarification → confirm", async () => {
    const h = harness({ lang: "hi", path: "/patients/p2" });
    const r1 = await handleUtterance("विज़िट जोड़ो बीपी", h.deps);
    expect(r1.pending).toBeUndefined();
    expect(h.ctx.visitDraft?.patientId).toBe("p2");
    expect(r1.say).toMatch(/ब्लड प्रेशर/); // asks for the missing BP value
    const r2 = await handleUtterance("बीपी 120 बटा 80 वज़न 65 किलो", h.deps);
    expect(r2.pending?.kind === "confirm" && r2.pending.visit).toEqual({ patientId: "p2", patientName: "Sunita Rao", draft: { systolic: 120, diastolic: 80, weightKg: 65 } });
    expect(h.saveVisit).not.toHaveBeenCalled();
  });
  it("a correction during confirmation keeps the other values", async () => {
    const h = harness({ path: "/patients/p2" });
    await handleUtterance("add visit bp 130/85 weight 60 kg", h.deps);
    const r = await handleUtterance("weight 61 kg", h.deps);
    expect(r.pending?.kind === "confirm" && r.pending.visit?.draft).toEqual({ systolic: 130, diastolic: 85, weightKg: 61 });
    expect(h.saveVisit).not.toHaveBeenCalled();
  });
  it("draft is dropped when the patient changes", async () => {
    const h = harness();
    await handleUtterance("select patient 2", h.deps);
    await handleUtterance("add visit bp", h.deps);
    expect(h.ctx.visitDraft?.patientId).toBe("p2");
    await handleUtterance("select patient 3", h.deps);
    expect(h.ctx.visitDraft).toBeUndefined();
  });
  it("refuses to save if the patient changed after confirmation was shown", async () => {
    const h = harness({ path: "/patients/p2" });
    await handleUtterance("add visit weight 60 kg", h.deps);
    h.path = "/patients/p3";
    const r = await handleUtterance("yes", h.deps);
    expect(r.tone).toBe("warning");
    expect(h.saveVisit).not.toHaveBeenCalled();
  });
  it("implausible values are not proposed", async () => {
    const h = harness({ path: "/patients/p2" });
    const r = await handleUtterance("add visit bp 400 over 85", h.deps);
    expect(r.pending).toBeUndefined();
    expect(h.saveVisit).not.toHaveBeenCalled();
  });
  it("failed or unverified save reports failure honestly", async () => {
    for (const o of [{ saveFails: true }, { verifyFails: true }]) {
      const h = harness({ path: "/patients/p2", ...o });
      await handleUtterance("add visit weight 60 kg", h.deps);
      expect((await handleUtterance("yes", h.deps)).tone).toBe("error");
      expect(h.audits).toContain("VOICE_HOME_VISIT:FAILED");
    }
  });
  it("doctors cannot add visits by voice", async () => {
    const h = harness({ role: "DOCTOR", path: "/patients/p2" });
    const r = await handleUtterance("add visit weight 60 kg", h.deps);
    expect(r.tone).toBe("warning");
    expect(r.pending).toBeUndefined();
  });
  it("warning signs get emergency guidance first", async () => {
    const h = harness({ path: "/patients/p2" });
    const r = await handleUtterance("add visit bp 150/95 notes chest pain since morning", h.deps);
    expect(r.say).toMatch(/call 108/);
  });
});

describe("SET_REMINDER", () => {
  it("confirms resolved date, time, title and patient before saving", async () => {
    const h = harness({ path: "/patients/p2" });
    const r = await handleUtterance("remind me tomorrow at 10 am to check her BP", h.deps);
    expect(r.pending?.kind === "confirm" && r.pending.reminder).toEqual({ title: "check her BP", dueAt: "2026-12-19T04:30:00.000Z", patientId: "p2", patientName: "Sunita Rao" });
    expect(r.pending?.kind === "confirm" && r.pending.lines).toEqual(["When: 19 Dec 2026, 10:00", "About: check her BP", "Patient: Sunita Rao"]);
    expect(h.saveReminder).not.toHaveBeenCalled();
    await handleUtterance("yes", h.deps);
    expect(h.saveReminder).toHaveBeenCalledTimes(1);
    expect(h.verifySaved).toHaveBeenCalledWith("reminder", "rem-1");
  });
  it("asks for a missing time, then completes", async () => {
    const h = harness({ lang: "te" });
    const r1 = await handleUtterance("ఎల్లుండి ఫాలో అప్ రిమైండర్ పెట్టు", h.deps);
    expect(r1.pending).toBeUndefined();
    const r2 = await handleUtterance("సాయంత్రం 5 గంటలకు", h.deps);
    expect(r2.pending?.kind === "confirm" && r2.pending.reminder?.dueAt).toBe("2026-12-20T11:30:00.000Z");
    expect(r2.pending?.kind === "confirm" && r2.pending.reminder?.title).toBe("ఫాలో అప్");
  });
  it("refuses a time in the past", async () => {
    const h = harness();
    const r = await handleUtterance("remind me today at 7 am", h.deps);
    expect(r.pending).toBeUndefined();
    expect(h.saveReminder).not.toHaveBeenCalled();
  });
  it("no saves nothing", async () => {
    const h = harness({ lang: "hi" });
    await handleUtterance("कल सुबह 10 बजे बीपी जांच की याद दिलाना", h.deps);
    await handleUtterance("नहीं", h.deps);
    expect(h.saveReminder).not.toHaveBeenCalled();
  });
});

describe("executor latency (transcript → confirmation card, stubbed API)", () => {
  it("20 runs stay well under 4 s", async () => {
    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const h = harness({ path: "/patients/px20" });
      const t0 = performance.now();
      const r = await handleUtterance("add visit BP 130 over 85 weight 62 kg sugar 140", h.deps);
      times.push(performance.now() - t0);
      expect(r.pending?.kind).toBe("confirm");
    }
    times.sort((a, b) => a - b);
    console.log(`executor-only latency over 20 runs: median ${times[10].toFixed(2)} ms, max ${times[19].toFixed(2)} ms`);
    expect(times[19]).toBeLessThan(4000);
  });
});
