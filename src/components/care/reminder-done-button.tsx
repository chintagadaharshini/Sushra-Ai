"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";

export function ReminderDoneButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const done = async () => {
    setBusy(true);
    setFailed(false);
    const res = await fetch(`/api/reminders/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "DONE" }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setFailed(true);
    router.refresh();
  };
  return (
    <button onClick={done} disabled={busy} aria-label={failed ? `Could not update “${title}”. Try again` : `Mark “${title}” done`} title={failed ? "Could not update — try again" : "Mark done"}
      className={`grid size-11 shrink-0 place-items-center rounded-lg border hover:border-brand-300 hover:bg-brand-50 cursor-pointer disabled:opacity-50 ${failed ? "border-red-300" : "border-line"}`}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
    </button>
  );
}
