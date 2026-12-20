"use client";
import { LANG_META } from "@/lib/domain";
import { useI18n } from "@/lib/i18n/client";
import { msg, type MessageKey } from "@/lib/i18n/messages";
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
const labels: Record<string, MessageKey> = {
  LINK_CREATED: msg("{0} created a link for {1}"),
  VIEWED: msg("{0} viewed {1}"),
  REVOKED: msg("{0} revoked access to {1}"),
  DENIED_ROLE: msg("{0} was denied access to {1}"),
  DENIED_EXPIRED: msg("{0} tried an expired link for {1}"),
  DENIED_REVOKED: msg("{0} tried a revoked link for {1}"),
  DENIED_INVALID: msg("{0} tried an invalid link for {1}"),
};
export function TemporarySharing() {
  const { tr, tx, uiLang } = useI18n();
  const stamp = (d: string) => new Date(d).toLocaleString(LANG_META[uiLang].bcp47, { dateStyle: "medium", timeStyle: "short" });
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
    ids.map((id) => tx(data?.records.find((r) => r.id === id)?.title) ?? tr("Unavailable record")).join(", ");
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
        say(d.error || tr("Select at least one record."));
        return;
      }
      show({
        ...d,
        qr: await qr.toDataURL(d.url, { width: 280, margin: 4, errorCorrectionLevel: "M" }).catch(() => ""),
      });
    } catch {
      say(tr("Check active links before trying again."));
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
      say(tr("Access revoked."));
    } catch {
      say(tr("Revocation could not be confirmed. Refresh and retry."));
    } finally {
      await load();
      wait(false);
    }
  }
  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{tr("Temporary doctor access")}</h2>
          <p className="text-sm text-muted">{tr("Share selected records without changing ongoing care access.")}</p>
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
          {tr("Share by QR")}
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
        <h3 className="mb-3 text-lg font-bold">{tr("Share with a doctor")}</h3>
        {issued ? (
          Date.parse(issued.expiresAt) <= now ? (
            <p>{tr("This link has expired.")}</p>
          ) : (
            <>
              {issued.qr && (
                <img
                  className="mx-auto"
                  src={issued.qr}
                  width={280}
                  height={280}
                  alt={tr("Scan to open the selected records")}
                />
              )}
              <p className="text-sm">
                {tr("Expires in {0}. Copy now. This link cannot be retrieved after closing.", remaining(issued.expiresAt, now))}
              </p>
              <input
                className="my-3 w-full rounded-lg border p-2"
                aria-label={tr("Share link")}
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
                    say(tr("Select the link above and copy it manually."));
                  }
                }}
              >
                {copied ? tr("Copied") : tr("Copy link")}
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
              {tr("Any signed-in doctor with this link can read these records until expiry or revocation. Each opening is logged.")}
            </p>
            <fieldset className="max-h-56 overflow-y-auto">
              <legend className="font-semibold">{tr("Choose up to 50 records")}</legend>
              {data?.records.map((r) => (
                <label key={r.id} className="flex gap-2 border-b border-line py-2">
                  <input type="checkbox" name="record" value={r.id} />
                  {tx(r.title)} · {new Date(r.recordDate).toLocaleDateString(LANG_META[uiLang].bcp47)}
                </label>
              ))}
            </fieldset>
            <label className="block">
              {tr("Expires after")}{" "}
              <select name="duration" className="rounded-lg border p-2" defaultValue="15">
                {data?.demo && <option value="1">{tr("1 minute (demo)")}</option>}
                <option value="15">{tr("15 minutes")}</option>
                <option value="60">{tr("1 hour")}</option>
                <option value="1440">{tr("24 hours")}</option>
              </select>
            </label>
            <Button variant="brand" type="submit" disabled={busy}>
              {tr("Create link")}
            </Button>
          </form>
        )}
        <Button variant="ghost" disabled={busy} onClick={() => dialog.current?.close()}>
          {tr("Close")}
        </Button>
        <p role="status">{tx(message)}</p>
      </dialog>
      <p role="status">{tx(message)}</p>
      <h3 className="font-semibold">{tr("Active links")} ({active.length})</h3>
      {active.map((l) => (
        <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-50 p-3">
          <span className="flex-1">{names(l.recordIds)}</span>
          <span className="tabular-nums">{remaining(l.expiresAt, now)}</span>
          <Button variant="danger" disabled={busy} onClick={() => void revoke(l.id)}>
            {tr("Revoke")}
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{tr("Access log")}</h3>
        <Button variant="ghost" onClick={() => void load()}>
          {tr("Refresh log")}
        </Button>
      </div>
      <ol className="max-h-64 divide-y divide-line overflow-auto text-sm">
        {data?.events.map((e) => (
          <li className="py-2" key={e.id}>
            {tr(labels[e.event], e.viewerName ?? (e.event === "LINK_CREATED" || e.event === "REVOKED" ? tr("You") : tr("Visitor")), names(e.recordIds))} · {stamp(e.at)}
          </li>
        ))}
      </ol>
    </section>
  );
}
