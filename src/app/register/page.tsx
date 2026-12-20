"use client";
import { useI18n } from "@/lib/i18n/client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { Logo } from "@/components/app/logo";
import { LanguageSwitch } from "@/components/app/language-switch";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { RoleTabs } from "@/components/auth/role-tabs";
import { AuthAside } from "@/components/auth/auth-aside";
import { CITIES, cityLabel, DEPARTMENTS, LANGS, LANG_META, ROLES, ROLE_LABEL, registerSchema, type Role } from "@/lib/domain";

type Form = Record<string, string>;

function RegisterInner() {
  const { tr, tx, uiLang } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const initial = (ROLES as readonly string[]).includes(params.get("role") ?? "") ? (params.get("role") as Role) : "PATIENT";
  const [role, setRole] = useState<Role>(initial);
  const [f, setF] = useState<Form>({ preferredLanguage: uiLang, gender: "Female", city: "Vijayawada", district: "Vijayawada", specialization: "General Medicine" });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (f.password !== f.confirm) return setErrors({ confirm: tr("Passwords do not match") });
    const fields: Record<Role, string[]> = {
      PATIENT: ["gender", "yearOfBirth", "city"],
      DOCTOR: ["registrationNumber", "specialization", "facilityName", "city"],
      ASHA: ["ashaId", "village", "district", "phcName"],
    };
    const payload: Record<string, unknown> = { role, fullName: f.fullName, email: f.email, phone: f.phone, password: f.password, preferredLanguage: f.preferredLanguage };
    for (const k of fields[role]) payload[k] = f[k];
    const parsed = registerSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    const res = await fetch("/api/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(parsed.data) });
    if (res.ok) {
      router.push("/dashboard");
      router.refresh();
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? tr("Registration failed"));
      setBusy(false);
    }
  };

  const field = (k: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <Label htmlFor={`f-${k}`}>{label}</Label>
      <Input id={`f-${k}`} value={f[k] ?? ""} onChange={set(k)} aria-invalid={Boolean(errors[k])} {...props} />
      {errors[k] && <p className="mt-1 text-xs font-semibold text-bad">{tx(errors[k])}</p>}
    </div>
  );
  const citySelect = (k: string, label: string) => (
    <div><Label htmlFor={`f-${k}`}>{label}</Label><Select id={`f-${k}`} value={f[k]} onChange={set(k)}>{CITIES.map((c) => <option key={c.id} value={c.id}>{cityLabel(c, uiLang)}</option>)}</Select></div>
  );

  return (
    <main id="main" className="min-h-dvh">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 lg:grid-cols-2 lg:py-14">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3"><Link href="/"><Logo /></Link><LanguageSwitch /></div>
          <h1 className="mt-8 text-4xl font-extrabold tracking-tight">{tr("Create your account")}</h1>
          <p className="mt-2 text-muted">{tr("Already registered?")} <Link href="/login" className="font-bold text-brand-700 hover:underline">{tr("Sign in")}</Link></p>
          <form onSubmit={submit} noValidate className="mt-6 space-y-4 rounded-2xl border border-line bg-white p-5 shadow-soft" aria-label={tr("Register")}>
            <RoleTabs value={role} onChange={(r) => { setRole(r); setErrors({}); }} />
            {field("fullName", role === "DOCTOR" ? tr("Full name (as registered)") : tr("Full name"), { autoComplete: "name" })}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {field("email", tr("Email"), { type: "email", autoComplete: "email" })}
              {field("phone", tr("Mobile number"), { inputMode: "numeric", maxLength: 10, placeholder: tr("10 digits"), autoComplete: "tel" })}
            </div>

            {role === "PATIENT" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div><Label htmlFor="f-gender">{tr("Gender")}</Label><Select id="f-gender" value={f.gender} onChange={set("gender")}><option value="Female">{tr("Female")}</option><option value="Male">{tr("Male")}</option><option value="Other">{tr("Other")}</option></Select></div>
                {field("yearOfBirth", tr("Year of birth"), { inputMode: "numeric", maxLength: 4, placeholder: tr("e.g. 1965") })}
                {citySelect("city", tr("City"))}
              </div>
            )}
            {role === "DOCTOR" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {field("registrationNumber", tr("Medical council registration no."), { placeholder: tr("e.g. APMC/2010/12345") })}
                <div><Label htmlFor="f-spec">{tr("Specialization")}</Label><Select id="f-spec" value={f.specialization} onChange={set("specialization")}>{DEPARTMENTS.map((d) => <option key={d} value={d}>{tx(d)}</option>)}</Select></div>
                {field("facilityName", tr("Hospital / clinic"))}
                {citySelect("city", tr("City"))}
              </div>
            )}
            {role === "ASHA" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {field("ashaId", tr("ASHA ID"), { placeholder: tr("as on your ID card") })}
                {field("village", tr("Village / ward"))}
                {citySelect("district", tr("District"))}
                {field("phcName", tr("Primary Health Centre"))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {field("password", tr("Password"), { type: "password", autoComplete: "new-password", placeholder: tr("8+ characters, a letter and a number") })}
              {field("confirm", tr("Confirm password"), { type: "password", autoComplete: "new-password" })}
            </div>
            <div><Label htmlFor="f-lang">{tr("Preferred language")}</Label><Select id="f-lang" value={f.preferredLanguage} onChange={set("preferredLanguage")}>{LANGS.map((l) => <option key={l} value={l}>{LANG_META[l].native}</option>)}</Select></div>
            {role === "DOCTOR" && <p className="text-xs text-muted">{tr("Your registration number is shown as “verification pending” until it is verified.")}</p>}
            <p className="text-xs text-muted">{tr("Do not enter Aadhaar or other ID numbers.")}</p>
            {error && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm text-bad">{tx(error)}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <ArrowRight />}{tr("Register as {0}", tx(ROLE_LABEL[role]))}</Button>
          </form>
        </div>
        <AuthAside />
      </div>
    </main>
  );
}

export default function RegisterPage() {
  return <Suspense><RegisterInner /></Suspense>;
}
