"use client";
import { useEffect, useState } from "react";
import { remaining, useClock } from "@/components/share-clock";

type Result = {
  patient: string;
  expiresAt: string;
  records: {
    title: string;
    date: string;
    summary: string;
    details: unknown;
    labs: { name: string; value: string | number | null; unit: string; flag: string }[];
  }[];
};
function Details({ value }: { value: unknown }) {
  if (value == null) return null;
  if (typeof value !== "object") return <span>{String(value)}</span>;
  if (Array.isArray(value))
    return (
      <ul>
        {value.map((v, i) => (
          <li key={i}>
            <Details value={v} />
          </li>
        ))}
      </ul>
    );
  return (
    <dl>
      {Object.entries(value)
        .filter(([k, v]) => k !== "explain" && v != null)
        .map(([key, v]) => (
          <div className="my-1" key={key}>
            <dt className="font-semibold capitalize">{key.replace(/([A-Z])/g, " $1")}</dt>
            <dd>
              <Details value={v} />
            </dd>
          </div>
        ))}
    </dl>
  );
}
export default function ShareReader({ signedIn }: { signedIn: boolean }) {
  const [data, set] = useState<Result>();
  const [error, fail] = useState("");
  const now = useClock();
  useEffect(() => {
    const reload = () => location.reload();
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) reload();
    };
    window.addEventListener("hashchange", reload);
    window.addEventListener("pageshow", restore);
    const controller = new AbortController();
    // Cancel the first development Strict Mode effect before starting a view.
    const timer = setTimeout(async () => {
      const token = location.hash.slice(1);
      if (!signedIn && /^[A-Za-z0-9_-]{43}$/.test(token)) {
        location.replace("/login?share=1#" + token);
        return;
      }
      if (!/^[\w-]{43}$/.test(token)) {
        fail("Invalid link.");
        return;
      }
      try {
        const res = await fetch("/api/share", {
          method: "POST",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
          signal: controller.signal,
        });
        const d = await res.json();
        if (res.status === 403 && d.login) {
          location.replace("/login?share=1#" + token);
          return;
        }
        if (!res.ok) {
          fail(d.error);
          return;
        }
        set(d);
      } catch {
        if (!controller.signal.aborted) fail("Unable to open the link. Check your connection.");
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
      window.removeEventListener("hashchange", reload);
      window.removeEventListener("pageshow", restore);
    };
  }, [signedIn]);
  if (!data || Date.parse(data.expiresAt) <= now)
    return (
      <main className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-bold">
          {error || (data ? "This link has expired." : "Checking access…")}
        </h1>
      </main>
    );
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4 text-ink">
      <header className="rounded-2xl bg-brand-700 p-5 text-white">
        <p>Sushra AI · Read only</p>
        <h1 className="my-2 text-2xl font-bold">{data.patient}</h1>
        <p>Access expires in {remaining(data.expiresAt, now)}</p>
      </header>
      {data.records.map((r, i) => (
        <article key={i} className="space-y-3 rounded-2xl border border-line bg-white p-5 break-words">
          <h2 className="text-xl font-bold">{r.title}</h2>
          <p>{new Date(r.date).toLocaleDateString("en-IN")}</p>
          <p>{r.summary}</p>
          <Details value={r.details} />
          {r.labs.map((l, j) => (
            <div key={j} className="flex flex-wrap justify-between gap-2 border-t border-line pt-2">
              <span>{l.name}</span>
              <strong>
                {l.value ?? "—"} {l.unit}
              </strong>
              <span className={["low", "high"].includes(l.flag) ? "font-semibold text-bad" : "text-muted"}>
                {l.flag === "unknown" ? "No flag available" : l.flag}
              </span>
            </div>
          ))}
        </article>
      ))}
    </main>
  );
}
