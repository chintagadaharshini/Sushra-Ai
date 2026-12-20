// Turns an utterance into a verified application action.
// capture → text → intent → params → validate → (confirm) → execute → verify → respond
// All side effects go through `deps`, which keeps this module framework-free and testable.
import { CITY_IDS, DEPARTMENTS, cityName, containsSensitive, formatDate, type Lang, type RecordSummaryDTO, type Role } from "../domain";
import type { Explanation } from "../explain";
import { intentSchema, parseChoice, parseConfirmation, recognize, type FormField, type Intent, type RecordCategory } from "./intents";
import { CATEGORY_LABELS, DIR_WORDS, EDGE_WORDS, FIELD_LABELS, VALUE_LABELS, pageHelp, t } from "./responses";
import type { FormBridge, FormId } from "./form-bridge";
import type { ActivePatient, ChoiceOption, ConversationContext, DiaryEntry, Pending, PendingChoice, PendingConfirm, PendingReminder, PendingVisit } from "./store";
import { formatMeasurement, measurementKindLabel, measurementWarning, parseMeasurement, parseSymptoms, symptomLabel } from "../health-diary";
import { mergeVisit, parseVisit, visitBody, visitIsEmpty, visitLines } from "./visit";
import { matchPatients } from "./names";
import { formatReminderWhen, istInstant, parseReminderText } from "../reminders";

/** A patient on the care-team member's list, numbered as on screen. */
export interface CarePatientRef {
  patientId: string;
  fullName: string;
  number: number;
  city?: string | null;
}

export interface ExecDeps {
  lang: Lang;
  /** Signed-in role; defaults to PATIENT. */
  role?(): Role;
  ctx: ConversationContext;
  setCtx(patch: Partial<ConversationContext>): void;
  setLang(l: Lang): void;
  pathname(): string;
  navigate(path: string): void;
  back(): void;
  waitFor(pred: () => boolean, timeoutMs?: number): Promise<boolean>;
  scroll(direction: "up" | "down" | "top" | "bottom"): "moved" | "at-top" | "at-bottom";
  forms: { get(id: FormId): FormBridge | undefined };
  facilityResult(): { key: string; count: number; at: number } | undefined;
  api: {
    listRecords(): Promise<RecordSummaryDTO[]>;
    explain(recordId: string, lang: Lang): Promise<Explanation>;
    audit(action: string, outcome: "SUCCESS" | "DENIED" | "FAILED", entityId?: string): void;
    /** Saves a confirmed health-diary entry (patient-reported); resolves with the stored id. */
    saveDiary?(entry: DiaryEntry): Promise<{ id: string }>;
    /** Care team: the numbered patient list (same order as the patients page). */
    listPatients?(): Promise<CarePatientRef[]>;
    /** ASHA: saves a confirmed home visit through the existing visit API; resolves with the record id. */
    saveVisit?(patientId: string, body: Record<string, unknown>): Promise<{ id: string }>;
    /** Saves a confirmed reminder; resolves with its id. */
    saveReminder?(r: { title: string; dueAt: string; patientId?: string }): Promise<{ id: string }>;
    /** Reads a saved item back to prove it was stored (record or reminder). */
    verifySaved?(kind: "record" | "reminder", id: string): Promise<boolean>;
    /** Optional LLM fallback: proposes an intent for utterances the deterministic router can't map. */
    interpret?(text: string, lang: Lang): Promise<Intent | null>;
  };
  onExplanation?(e: Explanation): void;
  now?(): number;
}

export interface TurnResult {
  say: string;
  sayLang: Lang;
  tone?: "normal" | "error" | "warning" | "success";
  intent?: Intent["type"];
  explanation?: Explanation;
  pending?: Pending;
}

const ok = (say: string, sayLang: Lang, extra: Partial<TurnResult> = {}): TurnResult => ({ say, sayLang, tone: "normal", ...extra });

function activeForm(deps: ExecDeps): FormId | null {
  const p = deps.pathname();
  if (p.startsWith("/appointments") && deps.forms.get("appointment-request")) return "appointment-request";
  if (p.startsWith("/profile")) return "preferences";
  return null;
}

function recordIdFromPath(p: string): string | undefined {
  const m = p.match(/^\/records\/([^/?#]+)/) ?? p.match(/^\/patients\/[^/?#]+\/records\/([^/?#]+)/);
  return m?.[1];
}

const roleOf = (deps: ExecDeps): Role => deps.role?.() ?? "PATIENT";

async function go(deps: ExecDeps, path: string, matchPrefix = path.split("?")[0]): Promise<boolean> {
  if (deps.pathname() === matchPrefix && !path.includes("?")) return true;
  deps.navigate(path);
  return deps.waitFor(() => deps.pathname() === matchPrefix, 6000);
}

// ---------------------------------------------------------------------------
export async function handleUtterance(text: string, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const trimmed = text.trim();
  if (!trimmed) return ok(t(lang, "unknown"), lang, { tone: "warning" });

  if (containsSensitive(trimmed)) {
    deps.api.audit("SENSITIVE_INPUT_BLOCKED", "DENIED");
    return ok(t(lang, "blockedSensitive"), lang, { tone: "warning", intent: "BLOCKED_SENSITIVE" });
  }

  const pending = deps.ctx.pending;
  let droppedPending = false;

  if (pending?.kind === "confirm") {
    const c = parseConfirmation(trimmed);
    if (c === "yes") {
      deps.setCtx({ pending: undefined }); // cleared before saving: a second "yes" can never save twice
      if (pending.visit) return saveVisit(pending.visit, deps);
      if (pending.reminder) return saveReminder(pending.reminder, deps);
      if (pending.submitForm) return submitAppointment(deps);
      return pending.diary ? saveDiaryEntry(pending.diary, deps) : applyConfirmedField(pending, deps);
    }
    if (c === "no" || recognize(trimmed).type === "CANCEL_ACTION") {
      deps.setCtx({ pending: undefined });
      deps.api.audit("FORM_UPDATE_DECLINED", "DENIED");
      return ok(t(lang, "cancelled"), lang, { intent: "CANCEL_ACTION" });
    }
    droppedPending = true;
  } else if (pending?.kind === "choose") {
    const idx = parseChoice(trimmed, pending.options.length);
    if (idx !== null) {
      deps.setCtx({ pending: undefined });
      return resolveChoice(pending, idx, deps);
    }
    if (recognize(trimmed).type === "CANCEL_ACTION") {
      deps.setCtx({ pending: undefined });
      return ok(t(lang, "cancelled"), lang, { intent: "CANCEL_ACTION" });
    }
    droppedPending = true;
  }

  const path = deps.pathname();
  let intent = recognize(trimmed, {
    hasVisiblePatients: path === "/patients" && (deps.ctx.visiblePatientIds?.length ?? 0) > 0,
    hasVisibleRecords: path === "/records" && deps.ctx.visibleRecordIds.length > 0,
    hasSelectedRecord: Boolean(deps.ctx.selectedRecordId || recordIdFromPath(path)),
    activeForm: activeForm(deps),
    role: roleOf(deps),
    draft: deps.ctx.visitDraft ? "visit" : deps.ctx.reminderDraft ? "reminder" : undefined,
  });

  if (intent.type === "UNKNOWN" && deps.api.interpret) {
    // The proposal is schema-validated and then runs through the same guarded executor
    // (confirmations, whitelists and verification still apply).
    const proposed = await deps.api.interpret(trimmed, lang).catch(() => null);
    const valid = proposed ? intentSchema.safeParse(proposed) : null;
    // Health values may only come from the deterministic parser over the person's own words.
    if (valid?.success && valid.data.type !== "BLOCKED_SENSITIVE" && valid.data.type !== "LOG_HEALTH_ENTRY") {
      intent = valid.data;
      // Visit values and reminder times are parsed from the person's own words, never from the model.
      if (intent.type === "ADD_VISIT") intent = { type: "ADD_VISIT", params: { visitText: trimmed.slice(0, 300) } };
      if (intent.type === "SET_REMINDER") intent = { type: "SET_REMINDER", params: { reminderText: trimmed.slice(0, 300) } };
    }
  }

  if (droppedPending) {
    if (intent.type === "UNKNOWN") {
      // Still waiting — re-prompt rather than silently losing the pending action.
      const msg = pending!.kind === "confirm" ? t(lang, "sayYesNo") : t(lang, "choiceNotUnderstood");
      return ok(msg, lang, { tone: "warning", pending });
    }
    deps.setCtx({ pending: undefined });
    // A correction while a visit waits for confirmation ("weight 61") updates that draft, still unsaved.
    if (pending?.kind === "confirm" && pending.visit && intent.type === "ADD_VISIT") {
      deps.setCtx({ visitDraft: pending.visit });
      return executeIntent(intent, deps);
    }
  }

  const result = await executeIntent(intent, deps);
  if (droppedPending && intent.type !== "CANCEL_ACTION") result.say = `${t(lang, "pendingDropped")} ${result.say}`;
  return result;
}

// ---------------------------------------------------------------------------
export async function executeIntent(intent: Intent, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const p = intent.params ?? {};
  const base = { intent: intent.type } as const;
  const role = roleOf(deps);

  // Care-team roles work with *other people's* records, reached through their patient list.
  if (role !== "PATIENT") {
    const care = await executeCareIntent(intent, deps);
    if (care) return care;
  } else if (intent.type === "OPEN_PATIENTS" || intent.type === "SELECT_PATIENT" || intent.type === "ADD_VISIT") {
    return ok(t(lang, "notForPatients"), lang, { ...base, tone: "warning" });
  }

  switch (intent.type) {
    case "BLOCKED_SENSITIVE":
      deps.api.audit("SENSITIVE_INPUT_BLOCKED", "DENIED");
      return ok(t(lang, "blockedSensitive"), lang, { ...base, tone: "warning" });

    case "CANCEL_ACTION":
      if (deps.ctx.pending || deps.ctx.visitDraft || deps.ctx.reminderDraft) {
        deps.setCtx({ pending: undefined, visitDraft: undefined, reminderDraft: undefined });
        return ok(t(lang, "cancelled"), lang, base);
      }
      return ok(t(lang, "nothingToCancel"), lang, base);

    case "LOG_HEALTH_ENTRY":
      if (role !== "PATIENT") return ok(t(lang, "diaryPatientsOnly"), lang, { ...base, tone: "warning" });
      return proposeDiaryEntry(p.diaryText ?? "", deps);
    case "OPEN_TIMELINE":
      if (role !== "PATIENT") return ok(t(lang, "careOpenRecordFirst"), lang, { ...base, tone: "warning" });
      return (await go(deps, "/timeline")) ? ok(t(lang, "openingTimeline"), lang, base) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
    case "OPEN_CARE_PLAN":
      if (role !== "PATIENT") return (await go(deps, "/dashboard")) ? ok(t(lang, "careTasksOnDashboard"), lang, base) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
      return (await go(deps, "/care-plan")) ? ok(t(lang, "openingCarePlan"), lang, base) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
    case "OPEN_TRENDS":
      if (role !== "PATIENT") return ok(t(lang, "careOpenRecordFirst"), lang, { ...base, tone: "warning" });
      return (await go(deps, "/trends")) ? ok(t(lang, "openingTrends"), lang, base) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
    case "NAVIGATE_DASHBOARD":
      return (await go(deps, "/dashboard")) ? ok(t(lang, "openingDashboard"), lang, base) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });

    case "OPEN_PROFILE":
      return (await go(deps, "/profile")) ? ok(t(lang, "openingProfile"), lang, base) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });

    case "OPEN_HEALTH_RECORDS": {
      const before = deps.ctx.visibleRecordIds;
      const wasOnRecords = deps.pathname() === "/records";
      if (!(await go(deps, "/records"))) return ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
      if (!wasOnRecords) await deps.waitFor(() => deps.ctx.visibleRecordIds.length > 0 && deps.ctx.visibleRecordIds !== before, 4000);
      const n = deps.ctx.visibleRecordIds.length;
      deps.api.audit("VOICE_OPEN_RECORDS", "SUCCESS");
      return ok(`${t(lang, "openingRecords")}${n ? " " + t(lang, "recordsShown", { n }) : ""}`, lang, base);
    }

    case "BOOK_APPOINTMENT":
      return bookAppointment(intent, deps);

    case "OPEN_APPOINTMENTS": {
      const target = p.booking ? "/appointments?new=1" : "/appointments";
      if (!(await go(deps, target, "/appointments"))) return ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
      if (p.booking) {
        const formReady = await deps.waitFor(() => Boolean(deps.forms.get("appointment-request")), 4000);
        if (!formReady) return ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
        // Details said in the same sentence are filled straight into the form. Nothing is saved:
        // the person still reviews the form and presses Submit themselves.
        const form = deps.forms.get("appointment-request")!;
        const filled: string[] = [];
        if (p.department && validFieldValue("department", p.department)) {
          form.setField("department", p.department);
          filled.push(`${FIELD_LABELS.department[lang]}: ${p.department}`);
        }
        if (p.preferredDate && validFieldValue("preferredDate", p.preferredDate)) {
          form.setField("preferredDate", p.preferredDate);
          filled.push(`${FIELD_LABELS.preferredDate[lang]}: ${formatDate(p.preferredDate, lang)}`);
        }
        const fac = p.facilityQuery ? form.resolve?.("facility", p.facilityQuery) : undefined;
        if (fac) {
          form.setField("facility", fac.value);
          filled.push(`${FIELD_LABELS.facility[lang]}: ${fac.label}`);
        }
        if (filled.length > 0) {
          deps.api.audit("VOICE_FORM_FILL", "SUCCESS");
          return ok(t(lang, "bookingFilled", { value: filled.join(", "), next: t(lang, fac ? "bookingReview" : "bookingNeedFacility") }), lang, { ...base, tone: "success" });
        }
        return ok(t(lang, "openingBooking"), lang, base);
      }
      return ok(t(lang, "openingAppointments"), lang, base);
    }

    case "SEARCH_FACILITIES": {
      const qs = new URLSearchParams();
      if (p.city) qs.set("city", p.city);
      if (p.facilityType) qs.set("type", p.facilityType);
      const key = `${p.city ?? ""}|${p.facilityType ?? ""}`;
      const started = deps.now?.() ?? Date.now();
      deps.navigate(`/facilities${qs.toString() ? `?${qs}` : ""}`);
      const verified = await deps.waitFor(() => {
        const r = deps.facilityResult();
        return deps.pathname() === "/facilities" && !!r && r.key === key && r.at >= started;
      }, 6000);
      if (!verified) return ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
      const r = deps.facilityResult()!;
      const where = p.city ? whereText(p.city, lang) : "";
      const head = p.city ? t(lang, "openingFacilitiesCity", { city: cityName(p.city, lang) }) : t(lang, "openingFacilities");
      const tail = r.count > 0 ? t(lang, "facilitiesFound", { n: r.count, where }) : t(lang, "facilitiesNone", { where });
      deps.api.audit("VOICE_FACILITY_SEARCH", "SUCCESS");
      return ok(`${head} ${tail}`, lang, { ...base, tone: r.count > 0 ? "normal" : "warning" });
    }

    case "SHOW_HELP":
      if (p.openHelpPage) return (await go(deps, "/help")) ? ok(t(lang, "openingHelp"), lang, base) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
      return ok(pageHelp(deps.pathname(), lang), lang, base);

    case "SCROLL_PAGE": {
      const dir = p.direction ?? "down";
      const res = deps.scroll(dir);
      if (res === "moved") return ok(t(lang, "scrolled", { dir: DIR_WORDS[dir][lang] }), lang, base);
      return ok(t(lang, "scrollLimit", { edge: EDGE_WORDS[res === "at-top" ? "top" : "bottom"][lang] }), lang, base);
    }

    case "GO_BACK":
      deps.back();
      return ok(t(lang, "goingBack"), lang, base);

    case "CHANGE_LANGUAGE": {
      const target = p.targetLang ?? lang;
      deps.setLang(target);
      return ok(t(target, "languageChanged"), target, base);
    }

    case "UPDATE_FORM_FIELD":
      return proposeFieldChange(intent, deps);

    case "SET_REMINDER":
      return proposeReminder(p.reminderText ?? "", deps);

    case "OPEN_SPECIFIC_REPORT":
    case "EXPLAIN_REPORT":
      return handleRecordIntent(intent, deps);

    case "UNKNOWN":
    default:
      return ok(t(lang, "unknown"), lang, { ...base, tone: "warning" });
  }
}

/** Doctor / ASHA handling. Returns null for intents that work the same for every role. */
async function executeCareIntent(intent: Intent, deps: ExecDeps): Promise<TurnResult | null> {
  const lang = deps.lang;
  const p = intent.params ?? {};
  const base = { intent: intent.type } as const;
  const role = roleOf(deps);
  const path = deps.pathname();
  switch (intent.type) {
    case "OPEN_HEALTH_RECORDS":
    case "OPEN_PATIENTS": {
      if (p.register) {
        if (role !== "ASHA") {
          await go(deps, "/patients");
          return ok(t(lang, "onlyAshaRegisters"), lang, { ...base, tone: "warning" });
        }
        return (await go(deps, "/patients/register")) ? ok(t(lang, "openingRegisterPatient"), lang, base) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
      }
      const ids = deps.ctx.visiblePatientIds ?? [];
      if (path === "/patients" && typeof p.ordinal === "number" && ids[p.ordinal - 1]) {
        const target = `/patients/${ids[p.ordinal - 1]}`;
        return (await go(deps, target)) ? ok(t(lang, "openingPatient", { name: `#${p.ordinal}` }), lang, { ...base, tone: "success" }) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
      }
      return (await go(deps, "/patients")) ? ok(t(lang, "openingPatients"), lang, base) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
    }
    case "OPEN_SPECIFIC_REPORT": {
      const ids = deps.ctx.visiblePatientIds ?? [];
      if (path === "/patients" && typeof p.ordinal === "number" && ids[p.ordinal - 1]) {
        return (await go(deps, `/patients/${ids[p.ordinal - 1]}`)) ? ok(t(lang, "openingPatient", { name: `#${p.ordinal}` }), lang, { ...base, tone: "success" }) : ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
      }
      return ok(t(lang, "careOpenRecordFirst"), lang, { ...base, tone: "warning" });
    }
    case "EXPLAIN_REPORT": {
      const current = recordIdFromPath(path);
      if (!current) return ok(t(lang, "careOpenRecordFirst"), lang, { ...base, tone: "warning" });
      return explainRecordFlow(current, p.targetLang ?? lang, deps);
    }
    case "OPEN_APPOINTMENTS":
      return ok(t(lang, "careNotAvailable"), lang, { ...base, tone: "warning" });
    case "SELECT_PATIENT":
      return selectPatient(p, deps);
    case "ADD_VISIT":
      if (role !== "ASHA") return ok(t(lang, "visitAshaOnly"), lang, { ...base, tone: "warning" });
      return proposeVisit(p.visitText ?? "", deps);
    case "BOOK_APPOINTMENT":
      return ok(t(lang, "careNotAvailable"), lang, { ...base, tone: "warning" });
    case "UPDATE_FORM_FIELD":
      if (p.field === "department" || p.field === "preferredDate") return ok(t(lang, "careNotAvailable"), lang, { ...base, tone: "warning" });
      return null;
    default:
      return null;
  }
}

function whereText(city: string, lang: Lang) {
  const name = cityName(city, lang);
  if (lang === "en") return ` in ${name}`;
  if (lang === "hi") return `${name} में`;
  return `${name}లో`;
}

// ---------------------------------------------------------------------------
// Records: resolution, disambiguation, open, explain
// ---------------------------------------------------------------------------
export type Resolution = { kind: "one"; record: RecordSummaryDTO } | { kind: "many"; records: RecordSummaryDTO[] } | { kind: "none" };

export function resolveRecord(
  params: Intent["params"],
  all: RecordSummaryDTO[],
  ctx: { visibleRecordIds: string[]; onRecordsPage: boolean },
): Resolution {
  const byDateDesc = (a: RecordSummaryDTO, b: RecordSummaryDTO) => +new Date(b.recordDate) - +new Date(a.recordDate);
  let list = [...all].sort(byDateDesc);
  if (params.category) list = list.filter((r) => r.category === params.category);
  else if (params.reportsOnly) list = list.filter((r) => r.recordType === "LAB_REPORT" || r.recordType === "IMAGING");
  else if (ctx.onRecordsPage && ctx.visibleRecordIds.length) {
    const byId = new Map(all.map((r) => [r.id, r]));
    list = ctx.visibleRecordIds.map((id) => byId.get(id)).filter((r): r is RecordSummaryDTO => Boolean(r));
  }
  if (!list.length) return { kind: "none" };
  if (params.ordinal === "latest") return { kind: "one", record: [...list].sort(byDateDesc)[0] };
  if (params.ordinal === "oldest") return { kind: "one", record: [...list].sort(byDateDesc)[list.length - 1] };
  if (typeof params.ordinal === "number") {
    const r = list[params.ordinal - 1];
    return r ? { kind: "one", record: r } : { kind: "none" };
  }
  if (list.length === 1) return { kind: "one", record: list[0] };
  return { kind: "many", records: list.slice(0, 5) };
}

function toOptions(records: RecordSummaryDTO[], lang: Lang): ChoiceOption[] {
  return records.map((r) => ({ id: r.id, label: r.title, sublabel: `${formatDate(r.recordDate, lang)} · ${r.facilityName}` }));
}

async function handleRecordIntent(intent: Intent, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const p = intent.params ?? {};
  const isExplain = intent.type === "EXPLAIN_REPORT";
  const explainLang: Lang = p.targetLang ?? lang;
  const path = deps.pathname();

  // "explain it" / "explain this" → the record on screen, else the last selected one
  if (isExplain && !p.category && p.ordinal === undefined) {
    const current = recordIdFromPath(path) ?? deps.ctx.selectedRecordId;
    if (current) return explainRecordFlow(current, explainLang, deps);
  }
  if (!isExplain && p.anaphora && !p.category && p.ordinal === undefined) {
    const current = recordIdFromPath(path) ?? deps.ctx.selectedRecordId;
    if (current) return openRecord(current, undefined, deps);
  }

  let records: RecordSummaryDTO[];
  try {
    records = await deps.api.listRecords();
  } catch (e) {
    return ok(t(lang, (e as Error).message === "UNAUTHENTICATED" ? "sessionExpired" : "networkError"), lang, { intent: intent.type, tone: "error" });
  }

  // Nothing specified for "explain" and nothing selected → offer the latest reports.
  if (isExplain && !p.category && p.ordinal === undefined) {
    const reports = records.filter((r) => r.recordType === "LAB_REPORT" || r.recordType === "IMAGING").slice(0, 3);
    if (!reports.length) return ok(t(lang, "noRecordMatch"), lang, { intent: intent.type, tone: "warning" });
    const pending: PendingChoice = { kind: "choose", purpose: "explain", options: toOptions(reports, lang), explainLang };
    deps.setCtx({ pending });
    return ok(`${t(explainLang, "explainIntro")} ${t(lang, "explainWhich")}`, lang, { intent: intent.type, pending });
  }

  const res = resolveRecord(p, records, { visibleRecordIds: deps.ctx.visibleRecordIds, onRecordsPage: path === "/records" });
  if (res.kind === "none") return ok(t(lang, "noRecordMatch"), lang, { intent: intent.type, tone: "warning" });
  if (res.kind === "many") {
    const pending: PendingChoice = { kind: "choose", purpose: isExplain ? "explain" : "open", options: toOptions(res.records, lang), explainLang };
    deps.setCtx({ pending });
    return ok(t(lang, "chooseRecord", { n: res.records.length }), lang, { intent: intent.type, pending });
  }
  if (isExplain) return explainRecordFlow(res.record.id, explainLang, deps);
  return openRecord(res.record.id, res.record, deps, p.ordinal === "latest");
}

async function resolveChoice(pending: PendingChoice, idx: number, deps: ExecDeps): Promise<TurnResult> {
  const opt = pending.options[idx];
  if (pending.purpose === "patient") return activatePatientById(opt.id, deps);
  if (pending.purpose === "explain") return explainRecordFlow(opt.id, pending.explainLang ?? deps.lang, deps);
  return openRecord(opt.id, undefined, deps);
}

async function openRecord(id: string, known: RecordSummaryDTO | undefined, deps: ExecDeps, latest = false): Promise<TurnResult> {
  const lang = deps.lang;
  let rec = known;
  if (!rec) {
    try {
      rec = (await deps.api.listRecords()).find((r) => r.id === id);
    } catch {
      return ok(t(lang, "networkError"), lang, { intent: "OPEN_SPECIFIC_REPORT", tone: "error" });
    }
  }
  if (!rec) return ok(t(lang, "noRecordMatch"), lang, { intent: "OPEN_SPECIFIC_REPORT", tone: "warning" });
  if (!(await go(deps, `/records/${id}`))) return ok(t(lang, "navFailed"), lang, { intent: "OPEN_SPECIFIC_REPORT", tone: "error" });
  deps.setCtx({ selectedRecordId: id });
  deps.api.audit("VOICE_OPEN_RECORD", "SUCCESS", id);
  const label = CATEGORY_LABELS[rec.category as RecordCategory]?.[lang] ?? rec.title;
  const date = formatDate(rec.recordDate, lang);
  return ok(t(lang, latest ? "openingReportLatest" : "openingReport", { label, date }), lang, { intent: "OPEN_SPECIFIC_REPORT", tone: "success" });
}

async function explainRecordFlow(id: string, explainLang: Lang, deps: ExecDeps): Promise<TurnResult> {
  if (recordIdFromPath(deps.pathname()) !== id) {
    if (!(await go(deps, `/records/${id}`))) return ok(t(deps.lang, "navFailed"), deps.lang, { intent: "EXPLAIN_REPORT", tone: "error" });
  }
  deps.setCtx({ selectedRecordId: id });
  try {
    const explanation = await deps.api.explain(id, explainLang);
    deps.onExplanation?.(explanation);
    deps.api.audit("VOICE_EXPLAIN_RECORD", "SUCCESS", id);
    return ok(`${t(explainLang, "explainIntro")} ${explanation.spoken}`, explainLang, { intent: "EXPLAIN_REPORT", explanation, tone: "success" });
  } catch {
    deps.api.audit("VOICE_EXPLAIN_RECORD", "FAILED", id);
    return ok(t(explainLang, "explainFailed"), explainLang, { intent: "EXPLAIN_REPORT", tone: "error" });
  }
}

// ---------------------------------------------------------------------------
// Form filling (always confirmed)
// ---------------------------------------------------------------------------
const FIELD_FORM: Record<FormField, FormId> = {
  city: "preferences",
  preferredLanguage: "preferences",
  textScale: "preferences",
  voiceResponses: "preferences",
  department: "appointment-request",
  preferredDate: "appointment-request",
  facility: "appointment-request",
  notes: "appointment-request",
};

export function displayValue(field: FormField, value: string | boolean, lang: Lang): string {
  if (field === "city") return cityName(String(value), lang);
  if (field === "preferredDate") return formatDate(String(value), lang);
  if (field === "department") return String(value);
  return VALUE_LABELS[String(value)]?.[lang] ?? String(value);
}

function validFieldValue(field: FormField, value: unknown): boolean {
  switch (field) {
    case "city":
      return (CITY_IDS as readonly string[]).includes(String(value));
    case "preferredLanguage":
      return ["en", "hi", "te"].includes(String(value));
    case "textScale":
      return ["normal", "large", "xlarge"].includes(String(value));
    case "voiceResponses":
      return typeof value === "boolean";
    case "department":
      return (DEPARTMENTS as readonly string[]).includes(String(value));
    case "preferredDate":
      return /^\d{4}-\d{2}-\d{2}$/.test(String(value));
    case "facility":
      return typeof value === "string" && value.trim().length > 0 && value.length <= 200;
    case "notes":
      return typeof value === "string" && value.trim().length > 0 && value.length <= 300 && !containsSensitive(value);
  }
}

function proposeFieldChange(intent: Intent, deps: ExecDeps): TurnResult {
  const lang = deps.lang;
  const { field, value } = intent.params ?? {};
  if (!field || value === undefined || !validFieldValue(field, value)) return ok(t(lang, "unknown"), lang, { intent: intent.type, tone: "warning" });
  const formId = FIELD_FORM[field];
  if (formId === "appointment-request" && !deps.forms.get("appointment-request")) {
    return ok(t(lang, "formNotAvailable"), lang, { intent: intent.type, tone: "warning" });
  }
  let fieldValue: string | boolean = value;
  let shown = displayValue(field, value, lang);
  if (field === "facility") {
    const hit = deps.forms.get("appointment-request")?.resolve?.("facility", String(value));
    if (!hit) return ok(t(lang, "facilityNotFound"), lang, { intent: intent.type, tone: "warning" });
    fieldValue = hit.value;
    shown = hit.label;
  }
  const pending: PendingConfirm = {
    kind: "confirm",
    formId,
    field,
    value: fieldValue,
    displayField: FIELD_LABELS[field][lang],
    displayValue: shown,
    previousDisplay: deps.forms.get(formId)?.getDisplay(field),
  };
  deps.setCtx({ pending });
  return ok(`${t(lang, "confirmField", { field: pending.displayField, value: pending.displayValue })} ${t(lang, "sayYesNo")}`, lang, {
    intent: intent.type,
    pending,
  });
}

// ---------------------------------------------------------------------------
// Health diary: parse → (emergency guidance) → confirm → save → verify
// ---------------------------------------------------------------------------
export function proposeDiaryEntry(text: string, deps: ExecDeps): TurnResult {
  const lang = deps.lang;
  const base = { intent: "LOG_HEALTH_ENTRY" } as const;
  const sym = parseSymptoms(text);
  // Warning signs first: guidance is given before (and regardless of) saving anything.
  const emergency = sym.redFlag ? `${t(lang, "emergency")} ` : "";
  const m = parseMeasurement(text);
  if (m && !m.ok) {
    const kind = measurementKindLabel(m.kind, lang);
    return ok(emergency + t(lang, m.reason === "implausible" ? "diaryImplausible" : "diaryNeedValue", { kind }), lang, { ...base, tone: "warning" });
  }
  let entry: DiaryEntry;
  let say: string;
  if (m?.ok) {
    entry = { type: "measurement", measurement: m.measurement };
    const value = formatMeasurement(m.measurement, lang);
    say = `${m.contextAssumed ? `${t(lang, "contextAssumed")} ` : ""}${t(lang, "confirmMeasurement", { value })}`;
    if (measurementWarning(m.measurement)) say = `${t(lang, "readingWarning")} ${say}`;
  } else if (sym.codes.length > 0) {
    entry = { type: "symptom", codes: sym.codes, description: text.trim().slice(0, 300) };
    say = t(lang, "confirmSymptom", { value: sym.codes.map((c) => symptomLabel(c, lang)).join(", ") });
  } else {
    return ok(emergency + t(lang, "diaryNothingFound"), lang, { ...base, tone: "warning" });
  }
  const pending: PendingConfirm = {
    kind: "confirm",
    diary: entry,
    displayField: entry.type === "measurement" ? measurementKindLabel(entry.measurement.kind, lang) : t(lang, "symptomsLabel"),
    displayValue: entry.type === "measurement" ? formatMeasurement(entry.measurement, lang) : entry.codes.map((c) => symptomLabel(c, lang)).join(", "),
  };
  deps.setCtx({ pending });
  return ok(`${emergency}${say} ${t(lang, "sayYesNo")}`, lang, { ...base, tone: sym.redFlag ? "warning" : "normal", pending });
}

async function saveDiaryEntry(entry: DiaryEntry, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  if (!deps.api.saveDiary) return ok(t(lang, "diarySaveFailed"), lang, { intent: "LOG_HEALTH_ENTRY", tone: "error" });
  try {
    const saved = await deps.api.saveDiary(entry);
    if (!saved?.id) throw new Error("not saved");
    deps.api.audit("VOICE_DIARY_ENTRY", "SUCCESS", saved.id);
    return ok(t(lang, "diarySaved"), lang, { intent: "LOG_HEALTH_ENTRY", tone: "success" });
  } catch {
    deps.api.audit("VOICE_DIARY_ENTRY", "FAILED");
    return ok(t(lang, "diarySaveFailed"), lang, { intent: "LOG_HEALTH_ENTRY", tone: "error" });
  }
}

export async function applyConfirmedField(pending: PendingConfirm, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  if (!pending.formId || !pending.field || pending.value === undefined) return ok(t(lang, "updateFailed"), lang, { intent: "UPDATE_FORM_FIELD", tone: "error" });
  const formId = pending.formId, field = pending.field, value = pending.value;
  const vars = { field: pending.displayField, value: pending.displayValue };
  if (formId === "preferences" && !deps.pathname().startsWith("/profile")) {
    deps.navigate("/profile");
  }
  const ready = await deps.waitFor(() => Boolean(deps.forms.get(formId)), 6000);
  const form = deps.forms.get(formId);
  if (!ready || !form) return ok(t(lang, "navFailed"), lang, { intent: "UPDATE_FORM_FIELD", tone: "error" });

  form.setField(field, value);
  if (!form.save) {
    // Human must review and submit (e.g. appointment requests)
    deps.api.audit("VOICE_FORM_FILL", "SUCCESS");
    return ok(t(lang, "fieldFilled", vars), lang, { intent: "UPDATE_FORM_FIELD", tone: "success" });
  }
  try {
    const saved = await form.save(field, value);
    if (saved !== value) throw new Error("verification mismatch");
    deps.api.audit("VOICE_PREFERENCE_UPDATE", "SUCCESS");
    return ok(t(lang, "fieldSaved", vars), lang, { intent: "UPDATE_FORM_FIELD", tone: "success" });
  } catch {
    deps.api.audit("VOICE_PREFERENCE_UPDATE", "FAILED");
    return ok(t(lang, "updateFailed"), lang, { intent: "UPDATE_FORM_FIELD", tone: "error" });
  }
}

// ---------------------------------------------------------------------------
// Care team: active patient → visit draft → confirm → save → verify
// ---------------------------------------------------------------------------
const patientIdFromPath = (p: string) => p.match(/^\/patients\/([^/?#]+)/)?.[1]?.replace(/^register$/, "") || undefined;

/** The patient being worked on: the open patient page wins, else the one chosen by voice. */
async function currentPatient(deps: ExecDeps): Promise<ActivePatient | undefined> {
  const fromPath = patientIdFromPath(deps.pathname());
  const active = deps.ctx.activePatient;
  if (!fromPath) return active;
  if (active?.id === fromPath) return active;
  const p = (await deps.api.listPatients?.().catch(() => []))?.find((x) => x.patientId === fromPath);
  return p ? { id: p.patientId, name: p.fullName, number: p.number } : undefined;
}

function setActivePatient(p: ActivePatient, deps: ExecDeps) {
  const c = deps.ctx;
  const changed = c.activePatient?.id !== p.id;
  deps.setCtx({
    activePatient: p,
    // Drafts are bound to one patient: switching patients drops them.
    ...(c.visitDraft && c.visitDraft.patientId !== p.id ? { visitDraft: undefined } : {}),
    ...(c.reminderDraft?.patientId && c.reminderDraft.patientId !== p.id ? { reminderDraft: undefined } : {}),
    ...(changed && c.pending?.kind === "confirm" && (c.pending.visit || c.pending.reminder?.patientId) ? { pending: undefined } : {}),
  });
}

async function activatePatient(p: CarePatientRef, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  setActivePatient({ id: p.patientId, name: p.fullName, number: p.number }, deps);
  deps.api.audit("VOICE_SELECT_PATIENT", "SUCCESS", p.patientId);
  if (!(await go(deps, `/patients/${p.patientId}`))) return ok(t(lang, "navFailed"), lang, { intent: "SELECT_PATIENT", tone: "error" });
  return ok(t(lang, "patientSelected", { name: p.fullName, n: p.number }), lang, { intent: "SELECT_PATIENT", tone: "success" });
}

async function activatePatientById(id: string, deps: ExecDeps): Promise<TurnResult> {
  const p = (await deps.api.listPatients?.().catch(() => undefined))?.find((x) => x.patientId === id);
  return p ? activatePatient(p, deps) : ok(t(deps.lang, "networkError"), deps.lang, { intent: "SELECT_PATIENT", tone: "error" });
}

/** By list number, or by name. A name must match exactly one patient: otherwise ask, never guess. */
async function selectPatient(p: Intent["params"], deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const base = { intent: "SELECT_PATIENT" } as const;
  let list: CarePatientRef[];
  try {
    list = (await deps.api.listPatients?.()) ?? [];
  } catch (e) {
    return ok(t(lang, (e as Error).message === "UNAUTHENTICATED" ? "sessionExpired" : "networkError"), lang, { ...base, tone: "error" });
  }
  if (typeof p.patientNumber === "number") {
    const hit = list.find((x) => x.number === p.patientNumber);
    return hit ? activatePatient(hit, deps) : ok(t(lang, "patientNumberNotFound", { n: p.patientNumber, total: list.length }), lang, { ...base, tone: "warning" });
  }
  const q = p.patientQuery?.trim() ?? "";
  const matches = q ? matchPatients(q, list) : [];
  if (matches.length === 1) return activatePatient(matches[0], deps);
  if (matches.length === 0) return ok(t(lang, "patientNotFound", { name: q }), lang, { ...base, tone: "warning" });
  if (matches.length > 5) return ok(t(lang, "tooManyPatients"), lang, { ...base, tone: "warning" });
  const pending: PendingChoice = {
    kind: "choose",
    purpose: "patient",
    options: matches.map((m) => ({ id: m.patientId, label: m.fullName, sublabel: `#${m.number}${m.city ? ` · ${m.city}` : ""}` })),
  };
  deps.setCtx({ pending });
  return ok(t(lang, "choosePatient", { n: matches.length }), lang, { ...base, pending });
}

const VALUE_EXAMPLE: Record<string, Record<Lang, string>> = {
  BLOOD_PRESSURE: { en: "BP 130 over 85", hi: "बीपी 130 बटा 85", te: "బీపీ 130 బై 85" },
  GLUCOSE: { en: "sugar 140", hi: "शुगर 140", te: "షుగర్ 140" },
  WEIGHT: { en: "weight 60 kg", hi: "वज़न 60 किलो", te: "బరువు 60 కిలోలు" },
};
const VALUE_UNIT: Record<string, string> = { GLUCOSE: "mg/dL", WEIGHT: "kg", BLOOD_PRESSURE: "mmHg" };

export async function proposeVisit(text: string, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const base = { intent: "ADD_VISIT" } as const;
  const emergency = parseSymptoms(text).redFlag ? `${t(lang, "emergency")} ` : "";
  const patient = await currentPatient(deps);
  if (!patient) return ok(emergency + t(lang, "visitNeedPatient"), lang, { ...base, tone: "warning" });
  if (deps.ctx.activePatient?.id !== patient.id) setActivePatient(patient, deps);

  const parsed = parseVisit(text);
  const prev = deps.ctx.visitDraft?.patientId === patient.id ? deps.ctx.visitDraft.draft : undefined;
  const draft = mergeVisit(prev, parsed);
  const keep = (d = draft) => deps.setCtx({ visitDraft: { patientId: patient.id, patientName: patient.name, draft: d } });

  const issue = parsed.issues[0];
  if (issue) {
    keep();
    const kind = measurementKindLabel(issue.kind, lang);
    const msg =
      issue.reason === "missing-value" ? t(lang, "visitNeedValue", { kind, example: VALUE_EXAMPLE[issue.kind][lang] })
      : issue.reason === "implausible" ? t(lang, "diaryImplausible", { kind })
      : t(lang, "visitUnit", { kind, unit: VALUE_UNIT[issue.kind] });
    return ok(emergency + msg, lang, { ...base, tone: "warning" });
  }
  if (visitIsEmpty(draft)) {
    keep();
    return ok(emergency + t(lang, "visitWhatValues", { name: patient.name }), lang, { ...base, tone: emergency ? "warning" : "normal" });
  }
  if (!visitBody(draft).ok) {
    deps.setCtx({ visitDraft: undefined });
    return ok(emergency + t(lang, "visitInvalid"), lang, { ...base, tone: "warning" });
  }
  const lines = visitLines(draft, lang);
  const pending: PendingConfirm = {
    kind: "confirm",
    visit: { patientId: patient.id, patientName: patient.name, draft },
    displayField: t(lang, "visitFor", { name: patient.name }),
    displayValue: lines.join(" · "),
    lines,
  };
  deps.setCtx({ pending, visitDraft: undefined });
  return ok(`${emergency}${t(lang, "confirmVisit", { name: patient.name, values: lines.join(", ") })} ${t(lang, "sayYesNo")}`, lang, { ...base, tone: emergency ? "warning" : "normal", pending });
}

async function saveVisit(v: PendingVisit, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const base = { intent: "ADD_VISIT" } as const;
  const current = await currentPatient(deps);
  if (current?.id !== v.patientId) {
    deps.api.audit("VOICE_HOME_VISIT", "DENIED", v.patientId);
    return ok(t(lang, "visitPatientChanged"), lang, { ...base, tone: "warning" });
  }
  const body = visitBody(v.draft);
  if (!body.ok || !deps.api.saveVisit) return ok(t(lang, "visitSaveFailed"), lang, { ...base, tone: "error" });
  try {
    const saved = await deps.api.saveVisit(v.patientId, body.body);
    if (!saved?.id || (deps.api.verifySaved && !(await deps.api.verifySaved("record", saved.id)))) throw new Error("not verified");
    deps.api.audit("VOICE_HOME_VISIT", "SUCCESS", saved.id);
    return ok(t(lang, "visitSaved", { name: v.patientName }), lang, { ...base, tone: "success" });
  } catch {
    deps.api.audit("VOICE_HOME_VISIT", "FAILED", v.patientId);
    return ok(t(lang, "visitSaveFailed"), lang, { ...base, tone: "error" });
  }
}

// ---------------------------------------------------------------------------
// Reminders: resolve date + time (Asia/Kolkata) → confirm → save → verify
// ---------------------------------------------------------------------------
export async function proposeReminder(text: string, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const base = { intent: "SET_REMINDER" } as const;
  const now = new Date(deps.now?.() ?? Date.now());
  const r = parseReminderText(text, now);
  const prev = deps.ctx.reminderDraft;
  const patient = roleOf(deps) === "PATIENT" ? undefined : prev?.patientId ? { id: prev.patientId, name: prev.patientName ?? "" } : await currentPatient(deps);
  const title = r.title ?? prev?.title;
  const date = r.date && !(r.dateAssumed && prev?.date) ? r.date : prev?.date;
  if (!r.time || !date) {
    deps.setCtx({ reminderDraft: { date: r.date ?? prev?.date, title, patientId: patient?.id, patientName: patient?.name } });
    return ok(t(lang, "reminderNeedTime"), lang, { ...base, tone: "warning" });
  }
  const dueAt = istInstant(date, r.time);
  if (dueAt <= now) {
    deps.setCtx({ reminderDraft: { date, title, patientId: patient?.id, patientName: patient?.name } });
    return ok(t(lang, "reminderInPast"), lang, { ...base, tone: "warning" });
  }
  const reminder: PendingReminder = { title: title ?? t(lang, "reminderDefaultTitle"), dueAt: dueAt.toISOString(), patientId: patient?.id, patientName: patient?.name };
  const when = formatReminderWhen(dueAt, lang);
  const lines = [`${t(lang, "whenLabel")}: ${when}`, `${t(lang, "titleLabel")}: ${reminder.title}`, ...(patient ? [`${t(lang, "patientLabel")}: ${patient.name}`] : [])];
  const pending: PendingConfirm = { kind: "confirm", reminder, displayField: t(lang, "reminderLabel"), displayValue: lines.join(" · "), lines };
  deps.setCtx({ pending, reminderDraft: undefined });
  const forWhom = patient ? t(lang, "reminderFor", { name: patient.name }) : "";
  return ok(`${t(lang, "confirmReminder", { title: reminder.title, when, patient: forWhom })} ${t(lang, "sayYesNo")}`, lang, { ...base, pending });
}

async function saveReminder(r: PendingReminder, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const base = { intent: "SET_REMINDER" } as const;
  if (!deps.api.saveReminder) return ok(t(lang, "reminderSaveFailed"), lang, { ...base, tone: "error" });
  try {
    const saved = await deps.api.saveReminder({ title: r.title, dueAt: r.dueAt, ...(r.patientId ? { patientId: r.patientId } : {}) });
    if (!saved?.id || (deps.api.verifySaved && !(await deps.api.verifySaved("reminder", saved.id)))) throw new Error("not verified");
    deps.api.audit("VOICE_REMINDER", "SUCCESS", saved.id);
    return ok(t(lang, "reminderSaved", { when: formatReminderWhen(r.dueAt, lang) }), lang, { ...base, tone: "success" });
  } catch {
    deps.api.audit("VOICE_REMINDER", "FAILED");
    return ok(t(lang, "reminderSaveFailed"), lang, { ...base, tone: "error" });
  }
}

// ---------------------------------------------------------------------------
// Appointment: ONE sentence fills the whole form; ONE "yes" sends it.
// Nothing is saved until the person says yes (or presses Submit themselves).
// ---------------------------------------------------------------------------
async function bookAppointment(intent: Intent, deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const p = intent.params ?? {};
  const base = { intent: intent.type } as const;
  let form = deps.forms.get("appointment-request");
  if (!form) {
    if (!(await go(deps, "/appointments?new=1", "/appointments"))) return ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
    if (!(await deps.waitFor(() => Boolean(deps.forms.get("appointment-request")), 4000))) return ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
    form = deps.forms.get("appointment-request")!;
  }
  const filled: string[] = [];
  let dept = form.getDisplay("department");
  let date = form.getDisplay("preferredDate");
  let facility = form.getDisplay("facility");
  if (p.department && validFieldValue("department", p.department)) {
    form.setField("department", p.department);
    dept = p.department;
    filled.push(p.department);
  }
  if (p.preferredDate && validFieldValue("preferredDate", p.preferredDate)) {
    form.setField("preferredDate", p.preferredDate);
    date = formatDate(p.preferredDate, lang);
    filled.push(date);
  }
  if (p.facilityQuery) {
    // The facility list loads a moment after the form opens: wait for it before giving up.
    const q = p.facilityQuery;
    await deps.waitFor(() => Boolean(form!.resolve?.("facility", q)), 3000);
    const hit = form.resolve?.("facility", q);
    if (hit) {
      form.setField("facility", hit.value);
      facility = hit.label;
      filled.push(hit.label);
    }
  }
  if (p.notes && validFieldValue("notes", p.notes)) {
    form.setField("notes", p.notes);
    filled.push(p.notes);
  }
  if (filled.length > 0) deps.api.audit("VOICE_FORM_FILL", "SUCCESS");

  const missing: string[] = [];
  if (!facility) missing.push(FIELD_LABELS.facility[lang]);
  if (!date) missing.push(FIELD_LABELS.preferredDate[lang]);
  const summary = [facility, dept, date].filter(Boolean).join(" · ");
  const head = filled.length > 0 ? t(lang, "bookingFilled", { value: filled.join(", "), next: "" }).trim() : t(lang, "openingBooking");
  if (missing.length > 0) return ok(`${head} ${t(lang, "bookingMissing", { value: missing.join(", ") })}`, lang, { ...base, tone: filled.length > 0 ? "success" : "warning" });

  const pending: PendingConfirm = {
    kind: "confirm",
    submitForm: "appointment-request",
    displayField: lang === "te" ? "అపాయింట్‌మెంట్ అభ్యర్థన" : lang === "hi" ? "अपॉइंटमेंट अनुरोध" : "Appointment request",
    displayValue: summary,
    lines: [facility, dept, date].filter((x): x is string => Boolean(x)),
  };
  deps.setCtx({ pending });
  return ok(`${head} ${t(lang, "bookingConfirmSubmit", { value: summary })}`, lang, { ...base, pending, tone: "success" });
}

async function submitAppointment(deps: ExecDeps): Promise<TurnResult> {
  const lang = deps.lang;
  const base = { intent: "BOOK_APPOINTMENT" } as const;
  const form = deps.forms.get("appointment-request");
  if (!form?.submit) return ok(t(lang, "navFailed"), lang, { ...base, tone: "error" });
  try {
    const r = await form.submit();
    return r.ok ? ok(t(lang, "bookingSubmitted"), lang, { ...base, tone: "success" }) : ok(t(lang, "bookingSubmitFailed", { value: r.message ?? "" }), lang, { ...base, tone: "error" });
  } catch {
    return ok(t(lang, "bookingSubmitFailed", { value: "" }), lang, { ...base, tone: "error" });
  }
}
