// Measures the running app at BASE_URL (started by scripts/perf.mjs on a throw-away database).
// Voice action = recognised words in → action finished, using the app's real voice engine and real HTTP calls:
// for a save that means the "Yes", the database write and reading it back.
import fs from "node:fs";
import os from "node:os";
import { handleUtterance, type CarePatientRef, type ExecDeps } from "@/lib/voice/executor";
import type { ConversationContext } from "@/lib/voice/store";
import type { Lang } from "@/lib/domain";
import type { RecordSummaryDTO } from "@/lib/domain";

const BASE = process.env.BASE_URL!;
const LIMIT_MS = 4000;
const RUNS = 5;

async function signIn(identifier: string) {
  const res = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier, password: "Sushra@123" }) });
  if (!res.ok) throw new Error(`Sign-in failed (${res.status})`);
  const cookie = res.headers.get("set-cookie")!.split(";")[0];
  return async function api<T>(path: string, body?: unknown): Promise<T> {
    const r = await fetch(BASE + path, { method: body ? "POST" : "GET", headers: { cookie, "content-type": "application/json", "x-sv-channel": "VOICE" }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`${path} answered ${r.status}`);
    return (await r.json()) as T;
  };
}
type Api = Awaited<ReturnType<typeof signIn>>;

function assistant(api: Api, role: "ASHA" | "PATIENT", lang: Lang) {
  let path = role === "ASHA" ? "/patients" : "/dashboard";
  let ctx: ConversationContext = { visibleRecordIds: [] };
  const deps: ExecDeps = {
    lang, role: () => role, get ctx() { return ctx; }, setCtx: (p) => { ctx = { ...ctx, ...p }; }, setLang: () => {},
    pathname: () => path, navigate: (p) => { path = p.split("?")[0]; }, back: () => {}, waitFor: async (ok) => ok(), scroll: () => "moved",
    forms: { get: () => undefined }, facilityResult: () => undefined, now: () => Date.now(),
    api: {
      listRecords: async () => (await api<{ records: RecordSummaryDTO[] }>("/api/records")).records,
      explain: async (id, l) => (await api<{ explanation: Awaited<ReturnType<ExecDeps["api"]["explain"]>> }>(`/api/records/${id}/explain`, { lang: l, mode: "deterministic" })).explanation,
      listPatients: async () => (await api<{ patients: CarePatientRef[] }>("/api/care/patients")).patients,
      saveVisit: async (id, body) => (await api<{ record: { id: string } }>(`/api/care/patients/${id}/records`, body)).record,
      saveReminder: async (r) => (await api<{ reminder: { id: string } }>("/api/reminders", r)).reminder,
      verifySaved: async (kind, id) => Boolean(await api(kind === "record" ? `/api/records/${id}` : `/api/reminders/${id}`)),
      audit: () => {},
    },
  };
  return { say: (text: string) => handleUtterance(text, deps), path: () => path };
}

const results = new Map<string, number[]>();
async function timed<T>(name: string, work: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  const value = await work();
  results.set(name, [...(results.get(name) ?? []), performance.now() - t0]);
  return value;
}
function expectOk(condition: boolean, what: string) {
  if (!condition) throw new Error(`The action did not work, so its time means nothing: ${what}`);
}

const SAY: Record<Lang, { select: string; visit: string; yes: string; reminder: string; report: string }> = {
  en: { select: "select patient 20", visit: "add visit BP 130 over 85 weight 62 kg", yes: "yes", reminder: "remind me tomorrow at 10 am for BP check", report: "show my latest blood test report" },
  hi: { select: "मरीज नंबर 20 चुनो", visit: "विजिट जोड़ो बीपी 130 बटा 85 वजन 62 किलो", yes: "हाँ", reminder: "कल सुबह 10 बजे बीपी जांच की याद दिलाना", report: "मेरी ताज़ा ब्लड टेस्ट रिपोर्ट दिखाओ" },
  te: { select: "రోగి నంబర్ 20 ఎంచుకో", visit: "విజిట్ జోడించు బీపీ 130 బై 85 బరువు 62 కిలోలు", yes: "అవును", reminder: "రేపు ఉదయం 10 గంటలకు బీపీ చెక్ గుర్తు చేయి", report: "నా తాజా బ్లడ్ టెస్ట్ రిపోర్ట్ చూపించు" },
};

async function main() {
  const asha = await signIn("padma.asha@sushra.in");
  const patient = await signIn("lakshmi@sushra.in");
  await asha("/api/care/patients"); // open the routes once, as any first page view does
  await patient("/api/records");

  for (let run = 0; run < RUNS; run++) {
    for (const lang of ["en", "hi", "te"] as const) {
      const a = assistant(asha, "ASHA", lang);
      await timed(`voice: choose patient 20 (${lang})`, () => a.say(SAY[lang].select));
      expectOk(a.path().startsWith("/patients/"), `${lang} select → ${a.path()}`);
      const visit = await timed(`voice: visit card shown (${lang})`, () => a.say(SAY[lang].visit));
      expectOk(visit.pending?.kind === "confirm", `${lang} visit → ${visit.say}`);
      const saved = await timed(`voice: visit saved and checked (${lang})`, () => a.say(SAY[lang].yes));
      expectOk(saved.tone === "success", `${lang} visit yes → ${saved.say}`);
      const reminder = await timed(`voice: reminder card shown (${lang})`, () => a.say(SAY[lang].reminder));
      expectOk(reminder.pending?.kind === "confirm", `${lang} reminder → ${reminder.say}`);
      const kept = await timed(`voice: reminder saved and checked (${lang})`, () => a.say(SAY[lang].yes));
      expectOk(kept.tone === "success", `${lang} reminder yes → ${kept.say}`);
      const p = assistant(patient, "PATIENT", lang);
      await timed(`voice: open latest report (${lang})`, () => p.say(SAY[lang].report));
      expectOk(p.path().startsWith("/records/"), `${lang} report → ${p.path()}`);
    }
  }
  for (let run = 0; run < 20; run++)
    for (const path of ["/api/records", "/api/trends", "/api/timeline", "/api/reminders"]) await timed(`api: GET ${path}`, () => patient(path));

  const row = ([name, list]: [string, number[]]) => {
    const s = [...list].sort((x, y) => x - y);
    const at = (q: number) => Math.round(s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]);
    return { name, runs: s.length, medianMs: at(0.5), p95Ms: at(0.95), maxMs: at(1) };
  };
  const rows = [...results].map(row);
  const voice = [...results].filter(([n]) => n.startsWith("voice:")).flatMap(([, l]) => l);
  const total = row(["all voice actions", voice]);
  console.table(rows);
  console.log(`\nVoice action, recognised words → finished: median ${total.medianMs} ms, 95% within ${total.p95Ms} ms, slowest ${total.maxMs} ms (${total.runs} runs, limit ${LIMIT_MS} ms)`);
  const pass = Math.max(...voice) < LIMIT_MS;
  fs.writeFileSync("perf-results/app.json", JSON.stringify({ at: new Date().toISOString(), cpu: os.cpus()[0]?.model, node: process.version, limitMs: LIMIT_MS, pass, total, rows }, null, 2));
  console.log(pass ? "PASS: every voice action finished in under 4 seconds\n" : "FAIL: a voice action took 4 seconds or more\n");
  process.exitCode = pass ? 0 : 1;
}
void main().catch((e) => { console.error(e); process.exitCode = 1; });
