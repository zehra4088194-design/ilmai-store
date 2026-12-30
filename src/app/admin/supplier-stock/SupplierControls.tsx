"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { RefreshCw, ArrowUpRight } from "lucide-react";
import type { Controls, Report } from "@/lib/supplier-stock";
const notes = {
  apna: ["ApnaDropship", "Matches supplier product and variant IDs. Unknown quantities keep current stock. Automatic sync rotates through published items every 15 minutes."],
  hhc: [
    "HHC",
    "Updates matching product and variant IDs. Missing or uncertain results keep the last known stock.",
  ],
  gelato: [
    "Gelato",
    "Only hides a design when every supported region is out of stock. Print-on-demand products still use delivery quotes.",
  ],
  markaz: [
    "Markaz",
    "Upload a fresh Excel file to update matching SKUs. Empty quantities keep existing stock. Zero means sold out.",
  ],
};
const time = (v: string) =>
  new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Karachi",
  }).format(new Date(v));
export default function SupplierControls({ config: c }: { config: Controls }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [sync, enable] = useState(c.auto_sync),
    [hide, setHide] = useState(c.auto_hide);
  const [latest, setLatest] = useState<Report>();
  const r = latest ?? c.report;
  async function send(
    action: "sync" | "settings",
    autoSync = sync,
    autoHide = hide,
  ) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/supplier-stock", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-store-action": "supplier-stock",
        },
        body: JSON.stringify({
          action,
          provider: c.provider,
          autoSync,
          autoHide,
        }),
      });
      const data = await res.json();
      if (!res.ok)
        throw Error(data.error || "Unable to update stock controls.");
      if (action === "settings") {
        enable(autoSync);
        setHide(autoHide);
        setMessage("Settings saved.");
      } else {
        setLatest(data.report);
        setMessage(data.report?.message ?? "Check complete.");
      }
      router.refresh();
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : "Refresh and check the latest stock report.",
      );
    } finally {
      setBusy(false);
    }
  }
  const link = "/admin/products/markaz";
  const button =
    "inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-60";
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold">{notes[c.provider][0]}</h2>
        {c.provider === "markaz" ? (
          <Link className={button} href={link}>
            Import Excel <ArrowUpRight size={17} />
          </Link>
        ) : (
          <button
            className={button}
            disabled={busy}
            onClick={() => send("sync")}
          >
            <RefreshCw size={16} className={busy ? "animate-spin" : ""} />
            {busy ? "Working…" : "Sync Now"}
          </button>
        )}
      </div>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
        {notes[c.provider][1]}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-7 gap-y-3 border-t pt-4 text-sm font-semibold">
        {c.provider !== "markaz" && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-5 accent-teal-800"
              disabled={busy}
              checked={sync}
              onChange={(e) => send("settings", e.target.checked, hide)}
            />{" "}
            Auto Sync
          </label>
        )}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-5 accent-teal-800"
            disabled={busy}
            checked={hide}
            onChange={(e) => send("settings", sync, e.target.checked)}
          />{" "}
          Auto Hide
        </label>
        {c.provider !== "markaz" && (
          <p className="text-xs font-medium text-slate-500">
            {c.last_run
              ? "Last run " + time(c.last_run) + " PKT"
              : "No checks yet"}
          </p>
        )}
      </div>
      {r.checked !== undefined && (
        <p className="mt-4 text-sm">
          {r.checked} checked · {r.updated} synced · {r.hidden} hidden ·{" "}
          {r.skipped} unchanged · {r.failed} errors
          {r.more ? " · More listings queued for the next check." : ""}
        </p>
      )}
      <p
        role="status"
        className={
          "mt-2 text-sm " + (r.failed ? "text-amber-800" : "text-teal-900")
        }
      >
        {message || r.message}
      </p>
    </section>
  );
}
