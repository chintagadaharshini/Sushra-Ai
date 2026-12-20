import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { ReadAloud } from "./read-aloud";
import { cn } from "@/lib/utils";

/** The one thing to know on this screen, in plain words, with a large button that reads it aloud. */
export function KeyAlert({ title, lines, tone, speech }: { title: string; lines: string[]; tone: "warn" | "ok"; speech?: string }) {
  const Icon = tone === "warn" ? AlertTriangle : CheckCircle2;
  return (
    <section aria-label={title} data-testid="key-alert" className={cn("mb-6 rounded-2xl border p-4 sm:p-5", tone === "warn" ? "border-amber-300 bg-amber-50" : "border-brand-200 bg-brand-50")}>
      <h2 className="flex items-center gap-2 text-lg font-bold"><Icon className={cn("size-6 shrink-0", tone === "warn" ? "text-warn" : "text-brand-700")} aria-hidden />{title}</h2>
      <ul className="mt-2 space-y-1.5 text-[1.02rem]">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
      <ReadAloud text={speech ?? [title, ...lines].join(". ")} className="mt-3" />
    </section>
  );
}
