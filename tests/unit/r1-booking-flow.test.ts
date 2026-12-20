import { describe, expect, it, vi } from "vitest";
import { handleUtterance, type ExecDeps } from "@/lib/voice/executor";
import { matchFacility } from "@/lib/voice/phonetic";
import type { ConversationContext } from "@/lib/voice/store";
import type { FormBridge, FormId } from "@/lib/voice/form-bridge";
import type { Lang } from "@/lib/domain";

const FAC = [
  { id: "f-vizag", name: "Visakha District Government Hospital", city: "Visakhapatnam" },
  { id: "f-tpt", name: "Seven Hills Hospital", city: "Tirupati" },
];

function harness(lang: Lang = "te", submitOk = true) {
  let path = "/dashboard";
  let ctx: ConversationContext = { visibleRecordIds: [] };
  const forms = new Map<FormId, FormBridge>();
  const s: Record<string, string> = { department: "General Medicine", preferredDate: "", facility: "", notes: "" };
  const submit = vi.fn(async () => (submitOk ? { ok: true } : { ok: false, message: "Facility and date are needed." }));
  const form: FormBridge = {
    id: "appointment-request",
    fields: ["department", "preferredDate", "facility", "notes"],
    getDisplay: (f) => (f === "facility" ? FAC.find((x) => x.id === s.facility)?.name : s[f] || undefined),
    setField: (f, v) => { s[f] = String(v); },
    resolve: (_f, spoken) => { const h = matchFacility(spoken, FAC); return h ? { value: h.id, label: h.name } : undefined; },
    submit,
  };
  const deps: ExecDeps = {
    get lang() { return lang; },
    get ctx() { return ctx; },
    setCtx: (p) => { ctx = { ...ctx, ...p }; },
    setLang: (l) => { lang = l; },
    pathname: () => path,
    navigate: (p) => { path = p.split("?")[0]; if (path === "/appointments") forms.set("appointment-request", form); },
    back: vi.fn(),
    waitFor: async (pred) => pred(),
    scroll: () => "moved",
    forms: { get: (id) => forms.get(id) },
    facilityResult: () => undefined,
    api: { listRecords: async () => [], explain: vi.fn(), audit: vi.fn() } as ExecDeps["api"],
    now: () => 0,
  };
  return { deps, s, submit, get ctx() { return ctx; } };
}

describe("one voice command books an appointment", () => {
  it("Telugu: whole sentence fills the form, one yes submits", async () => {
    const h = harness("te");
    const r = await handleUtterance("అపాయింట్మెంట్ బుక్ చెయ్ విశాఖ డిస్ట్రిక్ట్ గవర్నమెంట్ హాస్పిటల్ కార్డియాలజీ రేపు", h.deps);
    expect(h.s.facility).toBe("f-vizag");
    expect(h.s.department).toBe("Cardiology");
    expect(h.s.preferredDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(h.ctx.pending?.kind).toBe("confirm");
    expect(h.submit).not.toHaveBeenCalled(); // nothing is sent before the yes
    expect(r.say).toContain("Visakha District Government Hospital");
    const done = await handleUtterance("అవును", h.deps);
    expect(h.submit).toHaveBeenCalledTimes(1);
    expect(done.tone).toBe("success");
  });
  it("English: 'and submit' still waits for the yes; 'no' sends nothing", async () => {
    const h = harness("en");
    await handleUtterance("book an appointment at Seven Hills hospital for dermatology tomorrow and submit", h.deps);
    expect(h.s.facility).toBe("f-tpt");
    expect(h.submit).not.toHaveBeenCalled();
    await handleUtterance("no", h.deps);
    expect(h.submit).not.toHaveBeenCalled();
  });
  it("missing facility: fills what it can and asks for the rest", async () => {
    const h = harness("en");
    const r = await handleUtterance("book an appointment for cardiology tomorrow", h.deps);
    expect(h.s.department).toBe("Cardiology");
    expect(h.ctx.pending).toBeUndefined();
    expect(r.say).toMatch(/Still needed/);
  });
  it("inside the open form: two changes in one sentence, then 'submit' + yes", async () => {
    const h = harness("te");
    await handleUtterance("అపాయింట్మెంట్ బుక్ చెయ్ సెవెన్ హిల్స్ హాస్పిటల్ కార్డియాలజీ రేపు", h.deps);
    await handleUtterance("no", h.deps);
    await handleUtterance("డిపార్ట్మెంట్ ని కార్డియాలజీ నుంచి మళ్ళీ జనరల్ మెడిసిన్ కి అండ్ డేట్ ని ఈరోజుకి సెట్ చెయ్", h.deps);
    expect(h.s.department).toBe("General Medicine");
    await handleUtterance("no", h.deps);
    await handleUtterance("ఈ రిక్వెస్ట్ సబ్మిట్ చెయ్", h.deps);
    await handleUtterance("అవును, పంపండి", h.deps);
    expect(h.submit).toHaveBeenCalledTimes(1);
  });
  it("a failed send is reported, never claimed as done", async () => {
    const h = harness("en", false);
    await handleUtterance("book an appointment at Seven Hills hospital for dermatology tomorrow", h.deps);
    const r = await handleUtterance("yes", h.deps);
    expect(r.tone).toBe("error");
  });
  it("Hindi: the sentence from the live test fills the facility in one go", async () => {
    const h = harness("hi");
    await handleUtterance("एक नई अपॉइंटमेंट फॉर्म में अस्पताल को विशाखापत्तनम डिस्टिक गवर्नमेंट हॉस्पिटल से सेट करो", h.deps);
    expect(h.s.facility).toBe("f-vizag");
  });
});
