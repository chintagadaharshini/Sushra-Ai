import { getI18n } from "@/lib/i18n/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, CalendarDays, ClipboardList, FileHeart, Mic, ShieldCheck, AlertCircle, CheckCircle2, Users } from "lucide-react";
import { getSessionUser, type SessionUser } from "@/server/session";
import { prisma } from "@/server/db";
import { getHealthDataProvider } from "@/server/abdm";
import { activeConsentWhere } from "@/server/care";
import { taskSummary } from "@/server/care-tasks";
import { TaskSummaryCard } from "@/components/care/task-summary-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TryCommand, OpenAssistantButton } from "@/components/app/try-command";
import { KeyAlert } from "@/components/app/key-alert";
import { TrendChart } from "@/components/app/trend-chart";
import { LANG_META, RECORD_TYPE_LABEL, cityName, formatDate } from "@/lib/domain";
import { activityLabel } from "@/lib/activity";

export async function generateMetadata() {
  const { tr } = await getI18n();
  return { title: tr("Dashboard") };
}

import { DoctorDashboard } from "@/components/dashboards/doctor-dashboard";
import { AshaDashboard } from "@/components/dashboards/asha-dashboard";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "ADMIN") redirect("/admin");
  if (user.role === "DOCTOR") return <DoctorDashboard user={user} />;
  if (user.role === "ASHA") return <AshaDashboard user={user} />;
  return <PatientDashboard user={user} />;
}

async function PatientDashboard({ user }: { user: SessionUser }) {
  const { tr, tx, uiLang } = await getI18n();
  const pid = user.profile!.id;
  const [records, appts, events, consents, hb, tasks] = await Promise.all([
    getHealthDataProvider().listRecords(pid),
    prisma.appointment.findMany({ where: { patientId: pid, status: { in: ["SCHEDULED", "REQUESTED"] } }, include: { facility: true }, orderBy: [{ scheduledAt: { sort: "asc", nulls: "first" } }, { preferredDate: { sort: "asc", nulls: "first" } }] }),
    prisma.auditEvent.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 7 }),
    prisma.consentRecord.findMany({ where: { patientId: pid, purpose: "CARE_ACCESS", ...activeConsentWhere() }, orderBy: { createdAt: "desc" } }),
    prisma.labResult.findMany({ where: { testCode: "HGB", record: { patientId: pid } }, include: { record: { select: { recordDate: true } } } }),
    taskSummary(user),
  ]);
  // Draw the reference band only if every report used the same lab range (never a made-up range).
  const hbSameRange = hb.length > 0 && hb.every((h) => h.refLow === hb[0].refLow && h.refHigh === hb[0].refHigh && h.unit === hb[0].unit);
  const next = appts.find((a) => a.scheduledAt && a.scheduledAt > new Date());
  const flagged = records.filter((r) => r.abnormalCount > 0);
  const hbPoints = hb.map((h) => ({ date: h.record.recordDate.toISOString(), value: h.value! })).sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const hour = Number(new Date().toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }));
  const greet = hour < 12 ? tr("Good morning") : hour < 17 ? tr("Good afternoon") : tr("Good evening");

  // The few things that matter today, in plain words (also read aloud).
  const alerts = [
    ...(tasks.overdue.length ? [tr("{0} follow-ups from your doctor are overdue: {1}.", tasks.overdue.length, tasks.overdue.slice(0, 3).map((t) => t.title).join(", "))] : tasks.open.length ? [tr("You have {0} follow-ups to do.", tasks.open.length)] : []),
    ...(flagged.length ? [tr("{0} of your reports have values outside the lab's range. The latest is {1}. Please discuss it with your doctor.", flagged.length, tx(flagged[0].title))] : []),
    ...(next ? [tr("Your next appointment is {0}, {1}.", next.scheduledAt!.toLocaleString(LANG_META[uiLang].bcp47, { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" }), tx(next.department))] : []),
  ];

  const stats = [
    { label: tr("Next appointment"), value: next ? formatDate(next.scheduledAt!, uiLang) : tr("None"), sub: next ? tx(next.department) : tr("Book from Appointments"), icon: CalendarDays, href: "/appointments" },
    { label: tr("Health records"), value: String(records.length), sub: tr("{0} lab reports{1}", records.filter((r) => r.recordType === "LAB_REPORT").length, flagged.length ? tr(" · {0} with flagged values", flagged.length) : ""), icon: FileHeart, href: "/records" },
    { label: tr("My care plan"), value: String(tasks.open.length), sub: tasks.overdue.length ? tr("{0} overdue", tasks.overdue.length) : tasks.open.length ? tr("follow-ups to do") : tr("Nothing pending"), icon: ClipboardList, href: "/care-plan" },
    { label: tr("Care team"), value: String(consents.length), sub: consents.length ? tr("can view your records") : tr("Share with your doctor"), icon: Users, href: "/privacy" },
  ];

  return (
    <div>
      {/* Welcome */}
      <section className="relative mb-6 overflow-hidden rounded-3xl bg-ink p-6 text-white md:p-8">
        <div className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-brand-400/30 blur-3xl" aria-hidden />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="text-sm font-semibold text-brand-200">{greet}</p>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight md:text-4xl">{tr("Namaste,")} {user.displayName} 🙏</h1>
            <p className="mt-2 max-w-xl text-[0.95rem] text-slate-300">
              {user.profile!.fullName} · {tx(user.profile!.gender)}, {tr("born {0}", user.profile!.yearOfBirth)} · {cityName(user.preferences?.city ?? "", uiLang)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge className="bg-white/10 text-white">{tr("Health ID:")} {user.profile!.healthId}</Badge>
            </div>
          </div>
          <OpenAssistantButton className="flex items-center gap-3 rounded-2xl bg-white/10 p-3 pr-5 text-left ring-1 ring-white/20 hover:bg-white/15 cursor-pointer">
            <span className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-300 to-brand-600"><Mic className="size-7" aria-hidden /></span>
            <span>
              <span className="block font-bold">{tr("Speak to manage your health")}</span>
              <span className="block text-sm text-brand-200">తెలుగు · हिन्दी · English</span>
            </span>
          </OpenAssistantButton>
        </div>
      </section>

      <KeyAlert title={tr("Important for you today")} lines={alerts.length ? alerts : [tr("Nothing urgent right now.")]} tone={tasks.overdue.length || flagged.length ? "warn" : "ok"} />

      {/* Stats */}
      <section aria-label={tr("Overview")} className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, sub, icon: Icon, href }) => (
          <Link key={label} href={href} className="group rounded-2xl border border-line bg-white p-5 shadow-soft transition hover:border-brand-300">
            <div className="flex items-start justify-between">
              <p className="text-sm font-semibold text-muted">{label}</p>
              <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon className="size-5" aria-hidden /></span>
            </div>
            <p className="mt-1 text-2xl font-extrabold">{value}</p>
            <p className="text-sm text-muted">{sub}</p>
          </Link>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {/* Recent reports */}
          <Card>
            <CardHeader>
              <CardTitle>{tr("Recent medical reports")}</CardTitle>
              <Link href="/records" className="text-sm font-semibold text-brand-700 hover:underline">{tr("View all")}</Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {records.slice(0, 5).map((r) => (
                <Link key={r.id} href={`/records/${r.id}`} className="flex items-center gap-4 rounded-xl border border-line px-4 py-3 hover:border-brand-300 hover:bg-brand-50/40 max-sm:flex-wrap max-sm:gap-x-3 max-sm:gap-y-1.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-cream text-ink"><FileHeart className="size-5" aria-hidden /></span>
                  <span className="min-w-0 flex-1 max-sm:basis-[60%]">
                    <span className="block font-semibold sm:truncate">{tx(r.title)}</span>
                    <span className="block truncate text-sm text-muted">{formatDate(r.recordDate, uiLang)} · {tx(r.facilityName)}</span>
                  </span>
                  <span className="hidden sm:block"><Badge>{tx(RECORD_TYPE_LABEL[r.recordType])}</Badge></span>
                  {r.abnormalCount > 0 ? (
                    <Badge tone="warn"><AlertCircle aria-hidden />{tr("{0} outside range", r.abnormalCount)}</Badge>
                  ) : r.recordType === "LAB_REPORT" ? (
                    <Badge tone="brand"><CheckCircle2 aria-hidden />{tr("Within range")}</Badge>
                  ) : null}
                </Link>
              ))}
            </CardContent>
          </Card>

          {/* Trend */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>{tr("Haemoglobin over time")}</CardTitle>
                <p className="text-sm text-muted">{tr("From your CBC reports · g/dL")}{hbSameRange ? tr(" · shaded band is the lab's reference range") : ""}</p>
              </div>
              <Link href="/trends" className="text-sm font-semibold text-brand-700 hover:underline">{tr("All health trends")}</Link>
            </CardHeader>
            <CardContent>
              <TrendChart points={hbPoints} refLow={hbSameRange ? hb[0].refLow : null} refHigh={hbSameRange ? hb[0].refHigh : null} unit="g/dL" label={tr("Haemoglobin")} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{tr("Upcoming appointments")}</CardTitle>
              <Link href="/appointments" className="text-sm font-semibold text-brand-700 hover:underline">{tr("View all")}</Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {appts.length === 0 && <p className="text-sm text-muted">{tr("No upcoming appointments.")}</p>}
              {appts.slice(0, 3).map((a) => (
                <div key={a.id} className="rounded-xl border border-line p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{tx(a.department)}</p>
                    <Badge tone={a.status === "SCHEDULED" ? "brand" : "warn"}>{a.status === "SCHEDULED" ? tr("Scheduled") : tr("Requested")}</Badge>
                  </div>
                  <p className="text-sm text-muted">{a.doctorName ?? tr("Doctor to be assigned")} · {a.facility.name}</p>
                  <p className="mt-1 text-sm font-semibold text-ink-soft">
                    {a.scheduledAt ? a.scheduledAt.toLocaleString(LANG_META[uiLang].bcp47, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : tr("Preferred: {0}", formatDate(a.preferredDate!, uiLang))}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <TaskSummaryCard title={tr("Pending follow-ups")} tasks={[...tasks.open, ...tasks.awaiting]} empty={tr("No follow-ups from your doctor right now.")} href="/care-plan" linkLabel={tr("My care plan")} testId="patient-followups" />
          <Card>
            <CardHeader><CardTitle>{tr("My care team")}</CardTitle><Link href="/privacy" className="text-sm font-semibold text-brand-700 hover:underline">{tr("Manage")}</Link></CardHeader>
            <CardContent className="space-y-2">
              {consents.length === 0 && <p className="text-sm text-muted">{tr("No one can see your records yet. Share them with your doctor or ASHA worker from Privacy & Sharing.")}</p>}
              {consents.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-line p-3">
                  <span className="min-w-0"><span className="block truncate font-semibold">{c.grantedTo}</span><span className="block text-xs text-muted">{c.expiresAt ? tr("Until {0}", formatDate(c.expiresAt, uiLang)) : tr("Until you revoke")}</span></span>
                  <ShieldCheck className="size-5 shrink-0 text-brand-600" aria-hidden />
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{tr("Try a voice command")}</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <TryCommand cmd={tr("Show my health records")} />
              <TryCommand cmd={tr("Show me my latest blood test report")} />
              <TryCommand cmd={tr("Explain my medical report")} />
              <TryCommand cmd={tr("Find hospitals near Visakhapatnam")} />
              <TryCommand cmd={tr("Change my preferred city to Hyderabad")} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{tr("Recent activity")}</CardTitle><Activity className="size-5 text-muted" aria-hidden /></CardHeader>
            <CardContent>
              <ol className="relative space-y-3 border-l-2 border-line pl-4">
                {events.map((e) => (
                  <li key={e.id} className="relative">
                    <span className="absolute -left-[1.4rem] top-1.5 size-2.5 rounded-full bg-brand-500 ring-4 ring-white" aria-hidden />
                    <p className="text-sm font-semibold">
                      {tx(activityLabel(e.action))} {e.channel === "VOICE" && <Badge tone="brand" className="ml-1"><Mic aria-hidden />{tr("voice")}</Badge>}
                    </p>
                    <p className="text-xs text-muted">{e.createdAt.toLocaleString(LANG_META[uiLang].bcp47, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
