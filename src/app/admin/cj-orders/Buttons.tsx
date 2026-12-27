"use client";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
export default function Buttons({
  id,
  state,
  live,
}: {
  id: string;
  state: string;
  live: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [note, setNote] = useState("");
  const locked = useRef(false),
    router = useRouter();
  async function run(action: "approve" | "decline" | "refresh") {
    if (locked.current) return;
    if (
      action !== "refresh" &&
      !window.confirm(
        action === "approve"
          ? "Send this paid order and delivery details to CJ now? This creates a real supplier order. Pay CJ separately in My CJ."
          : "Decline this order? You must refund any payment separately in Safepay.",
      )
    )
      return;
    locked.current = true;
    setBusy(true);
    setNote("");
    try {
      const r = await fetch("/api/admin/cj/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-store-action": "cj-admin",
        },
        body: JSON.stringify({ id, action, confirm: action !== "refresh" }),
      });
      const data = await r.json();
      setNote(
        r.ok
          ? action === "approve"
            ? "Sent. Check shipping and pay in My CJ."
            : action === "decline"
              ? "Declined. Check refund in Safepay."
              : "Status checked."
          : data.error,
      );
    } catch {
      setNote(
        "No response. Reload and check the supplier order before taking further action.",
      );
    } finally {
      router.refresh();
      setBusy(false);
      locked.current = false;
    }
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm font-semibold">
      {state === "paid" && (
        <>
          {live && (
            <button
              disabled={busy}
              className="rounded-full bg-teal-800 px-5 py-3 text-white disabled:opacity-50"
              onClick={() => run("approve")}
            >
              Confirm &amp; send to CJ
            </button>
          )}
          <button
            disabled={busy}
            className="rounded-full border border-red-200 px-5 py-3 text-red-800"
            onClick={() => run("decline")}
          >
            Decline
          </button>
        </>
      )}
      {["payment_pending", "sending", "review", "submitted"].includes(
        state,
      ) && (
        <button
          disabled={busy}
          className="rounded-full border px-5 py-3"
          onClick={() => run("refresh")}
        >
          {["sending", "review"].includes(state)
            ? "Reconcile with CJ"
            : "Check status"}
        </button>
      )}
      <span role="status">{busy ? "Checking…" : note}</span>
    </div>
  );
}
