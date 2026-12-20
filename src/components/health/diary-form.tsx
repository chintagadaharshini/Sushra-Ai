"use client";
// Typed entry for the health diary — the text fallback for voice, with the same server validation.
import { useI18n } from "@/lib/i18n/client";
import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { ReadAloud } from "@/components/app/read-aloud";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { LIMITS, measurementWarning, RED_FLAG_CODES, SYMPTOM_CODES, symptomLabel, type MeasurementDraft, type SymptomCode } from "@/lib/health-diary";

type Kind = "BLOOD_PRESSURE" | "GLUCOSE" | "WEIGHT" | "SYMPTOM";

export function DiaryForm({ onSaved }: { onSaved: () => void }) {
  const { tr, tx, uiLang } = useI18n();
  const [kind, setKind] = useState<Kind>("BLOOD_PRESSURE");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [unit, setUnit] = useState("mg/dL");
  const [context, setContext] = useState("FASTING");
  const [codes, setCodes] = useState<SymptomCode[]>([]);
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err" | "warn"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    let body: unknown;
    let draft: MeasurementDraft | null = null;
    if (kind === "SYMPTOM") {
      if (!codes.length) return setMsg({ tone: "err", text: tr("Choose at least one symptom.") });
      body = { type: "symptom", codes, description: words.trim() || codes.map((c) => symptomLabel(c, "en")).join(", ") };
    } else {
      const x = Number(a), y = Number(b);
      if (!a || Number.isNaN(x) || (kind === "BLOOD_PRESSURE" && (!b || Number.isNaN(y)))) return setMsg({ tone: "err", text: tr("Enter the reading.") });
      draft = kind === "BLOOD_PRESSURE" ? { kind, systolic: x, diastolic: y, unit: "mmHg" } : kind === "GLUCOSE" ? { kind, value: x, unit: unit as "mg/dL" | "mmol/L", context: context as "FASTING" } : { kind, value: x, unit: unit === "lb" ? "lb" : "kg" };
      body = { type: "measurement", measurement: draft };
    }
    setBusy(true);
    try {
      const r = await fetch("/api/diary", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { issues?: { message: string }[]; error?: string };
        throw new Error(d.issues?.[0]?.message ?? d.error ?? tr("Could not save."));
      }
      const redFlag = kind === "SYMPTOM" && codes.some((c) => RED_FLAG_CODES.includes(c));
      setMsg(redFlag ? { tone: "warn", text: tr("Saved. This can be an emergency. Call 108 now, or go to the nearest hospital. Do not wait.") } : draft && measurementWarning(draft) ? { tone: "warn", text: tr("Saved. This reading is outside the usual range — if you feel unwell, contact your doctor, or call 108 in an emergency.") } : { tone: "ok", text: tr("Saved to your health diary.") });
      setA(""); setB(""); setCodes([]); setWords("");
      onSaved();
    } catch (err) {
      setMsg({ tone: "err", text: tr("{0} Nothing was saved.", tx((err as Error).message)) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" aria-label={tr("Add to health diary")}>
      <div>
        <Label htmlFor="d-kind">{tr("What would you like to record?")}</Label>
        <Select id="d-kind" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setUnit(e.target.value === "WEIGHT" ? "kg" : "mg/dL"); setMsg(null); }}>
          <option value="BLOOD_PRESSURE">{tr("Blood pressure")}</option>
          <option value="GLUCOSE">{tr("Blood sugar")}</option>
          <option value="WEIGHT">{tr("Weight")}</option>
          <option value="SYMPTOM">{tr("Symptoms")}</option>
        </Select>
      </div>
      {kind === "BLOOD_PRESSURE" && (
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="d-sys">{tr("Systolic (top, mmHg)")}</Label><Input id="d-sys" inputMode="numeric" min={LIMITS.systolic[0]} max={LIMITS.systolic[1]} type="number" value={a} onChange={(e) => setA(e.target.value)} /></div>
          <div><Label htmlFor="d-dia">{tr("Diastolic (bottom, mmHg)")}</Label><Input id="d-dia" inputMode="numeric" min={LIMITS.diastolic[0]} max={LIMITS.diastolic[1]} type="number" value={b} onChange={(e) => setB(e.target.value)} /></div>
        </div>
      )}
      {kind === "GLUCOSE" && (
        <div className="grid grid-cols-3 gap-3">
          <div><Label htmlFor="d-glu">{tr("Value")}</Label><Input id="d-glu" inputMode="decimal" type="number" step="0.1" value={a} onChange={(e) => setA(e.target.value)} /></div>
          <div><Label htmlFor="d-gu">{tr("Unit")}</Label><Select id="d-gu" value={unit} onChange={(e) => setUnit(e.target.value)}><option>mg/dL</option><option>mmol/L</option></Select></div>
          <div><Label htmlFor="d-gc">{tr("When")}</Label><Select id="d-gc" value={context} onChange={(e) => setContext(e.target.value)}><option value="FASTING">{tr("Fasting")}</option><option value="POST_MEAL">{tr("After food")}</option><option value="RANDOM">{tr("Random")}</option></Select></div>
        </div>
      )}
      {kind === "WEIGHT" && (
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="d-w">{tr("Weight")}</Label><Input id="d-w" inputMode="decimal" type="number" step="0.1" value={a} onChange={(e) => setA(e.target.value)} /></div>
          <div><Label htmlFor="d-wu">{tr("Unit")}</Label><Select id="d-wu" value={unit} onChange={(e) => setUnit(e.target.value)}><option value="kg">kg</option><option value="lb">lb</option></Select></div>
        </div>
      )}
      {kind === "SYMPTOM" && (
        <>
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">{tr("Symptoms")}</legend>
            <div className="flex flex-wrap gap-2">
              {SYMPTOM_CODES.map((c) => (
                <label key={c} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-canvas px-3 text-sm has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                  <input type="checkbox" checked={codes.includes(c)} onChange={() => setCodes((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))} />
                  {symptomLabel(c, uiLang)}
                </label>
              ))}
            </div>
          </fieldset>
          <div><Label htmlFor="d-words">{tr("In your own words (optional)")}</Label><Input id="d-words" maxLength={300} value={words} onChange={(e) => setWords(e.target.value)} /></div>
        </>
      )}
      {msg && <p role={msg.tone === "err" ? "alert" : "status"} className={msg.tone === "err" ? "text-sm text-bad" : msg.tone === "warn" ? "rounded-lg bg-amber-50 p-2 text-sm text-warn" : "text-sm text-brand-800"}>{tx(msg.text)}</p>}
      {msg && msg.tone !== "err" && <ReadAloud text={tx(msg.text)} auto />}
      <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Plus />}{tr("Save to diary")}</Button>
      <p className="text-xs text-muted">{tr("Saved as patient-reported information. It is not reviewed by a doctor unless you share it.")}</p>
    </form>
  );
}
