"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { Button } from "./ui/button";
import { remaining, useClock } from "./share-clock";

type LinkRow = { id: string; expiresAt: string; revokedAt: string | null; recordIds: string[] };
type Data = {
  records: { id: string; title: string; recordDate: string }[];
  links: LinkRow[];
  demo: boolean;
  events: { id: string; at: string; event: string; viewerName: string | null; recordIds: string[] }[];
};
const labels: Record<string, string> = {
  LINK_CREATED: "created a link for",
  VIEWED: "viewed",
  REVOKED: "revoked access to",
  DENIED_ROLE: "was denied access to",
  DENIED_EXPIRED: "tried an expired link for",
  DENIED_REVOKED: "tried a revoked link for",
  DENIED_INVALID: "tried an invalid link for",
};
const stamp = (d: string) => new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
export function TemporarySharing() {
  const [data, set] = useState<Data>();
  const [issued, show] = useState<{ id: string; url: string; qr: string; expiresAt: string }>();
  const [message, say] = useState("");
  const [busy, wait] = useState(false);
  const [copied, copy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const now = useClock();
  const seq = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++seq.current;
    try {
      const r = await fetch("/api/share-links", { cache: "no-store" });
      if (!r.ok) throw Error();
      const d: Data = await r.json();
      if (ticket === seq.current) set(d);
    } catch {
      if (ticket === seq.current) say("Could not refresh sharing. Try again.");
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => {
      if (!document.hidden) void load();
    }, 10000);
    return () => clearInterval(t);
  }, [load]);
  const names = (ids: string[]) =>
    ids.map((id) => data?.records.find((r) => r.id === id)?.title ?? "Unavailable record").join(", ");
  const active = data?.links.filter((l) => !l.revokedAt && Date.parse(l.expiresAt) > now) ?? [];
  async function create(form: FormData) {
    wait(true);
    say("");
    copy(false);
    try {
      const qr = await import("qrcode");
      const r = await fetch("/api/share-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recordIds: form.getAll("record"), minutes: Number(form.get("duration")) }),
      });
      const d = await r.json();
      if (!r.ok) {
        say(d.error || "Select at least one record.");
        return;
      }
      show({
        ...d,
        qr: await qr.toDataURL(d.url, { width: 280, margin: 4, errorCorrectionLevel: "M" }).catch(() => ""),
      });
    } catch {
      say("Check active links before trying again.");
    } finally {
      await load();
      wait(false);
    }
  }
  async function revoke(id: string) {
    say("");
    wait(true);
    try {
      const r = await fetch("/api/share-links/" + id + "/revoke", { method: "POST" });
      if (!r.ok) throw Error();
      set((d) => d && { ...d, links: d.links.filter((l) => l.id !== id) });
      say("Access revoked.");
    } catch {
      say("Revocation could not be confirmed. Refresh and retry.");
    } finally {
      await load();
      wait(false);
    }
  }
  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Temporary doctor access</h2>
          <p className="text-sm text-muted">Share selected records without changing ongoing care access.</p>
        </div>
        <Button
          variant="brand"
          disabled={!data || busy}
          onClick={() => {
            say("");
            show(undefined);
            dialog.current?.showModal();
          }}
        >
          Share by QR
        </Button>
      </div>
      <dialog
        ref={dialog}
        className="m-auto w-full max-w-md rounded-2xl p-6 text-ink backdrop:bg-slate-900/50"
        onClose={() => show(undefined)}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h3 className="mb-3 text-lg font-bold">Share with a doctor</h3>
        {issued ? (
          Date.parse(issued.expiresAt) <= now ? (
            <p>This link has expired.</p>
          ) : (
            <>
              {issued.qr && (
                <img
                  className="mx-auto"
                  src={issued.qr}
                  width={280}
                  height={280}
                  alt="Scan to open the selected records"
                />
              )}
              <p className="text-sm">
                Expires in {remaining(issued.expiresAt, now)}. Copy now. This link cannot be retrieved after
                closing.
              </p>
              <input
                className="my-3 w-full rounded-lg border p-2"
                aria-label="Share link"
                readOnly
                value={issued.url}
                onFocus={(e) => e.target.select()}
              />
              <Button
                variant="brand"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(issued.url);
                    copy(true);
                  } catch {
                    say("Select the link above and copy it manually.");
                  }
                }}
              >
                {copied ? "Copied" : "Copy link"}
              </Button>
            </>
          )
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void create(new FormData(e.currentTarget));
            }}
          >
            <p className="text-sm">
              Any signed-in doctor with this link can read these records until expiry or revocation. Each
              opening is logged.
            </p>
            <fieldset className="max-h-56 overflow-y-auto">
              <legend className="font-semibold">Choose up to 50 records</legend>
              {data?.records.map((r) => (
                <label key={r.id} className="flex gap-2 border-b border-line py-2">
                  <input type="checkbox" name="record" value={r.id} />
                  {r.title} · {new Date(r.recordDate).toLocaleDateString("en-IN")}
                </label>
              ))}
            </fieldset>
            <label className="block">
              Expires after{" "}
              <select name="duration" className="rounded-lg border p-2" defaultValue="15">
                {data?.demo && <option value="1">1 minute (demo)</option>}
                <option value="15">15 minutes</option>
                <option value="60">1 hour</option>
                <option value="1440">24 hours</option>
              </select>
            </label>
            <Button variant="brand" type="submit" disabled={busy}>
              Create link
            </Button>
          </form>
        )}
        <Button variant="ghost" disabled={busy} onClick={() => dialog.current?.close()}>
          Close
        </Button>
        <p role="status">{message}</p>
      </dialog>
      <p role="status">{message}</p>
      <h3 className="font-semibold">Active links ({active.length})</h3>
      {active.map((l) => (
        <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-50 p-3">
          <span className="flex-1">{names(l.recordIds)}</span>
          <span className="tabular-nums">{remaining(l.expiresAt, now)}</span>
          <Button variant="danger" disabled={busy} onClick={() => void revoke(l.id)}>
            Revoke
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Access log</h3>
        <Button variant="ghost" onClick={() => void load()}>
          Refresh log
        </Button>
      </div>
      <ol className="max-h-64 divide-y divide-line overflow-auto text-sm">
        {data?.events.map((e) => (
          <li className="py-2" key={e.id}>
            {e.viewerName ?? (e.event === "LINK_CREATED" || e.event === "REVOKED" ? "You" : "Visitor")}{" "}
            {labels[e.event]} {names(e.recordIds)} · {stamp(e.at)}
          </li>
        ))}
      </ol>
    </section>
  );
}
