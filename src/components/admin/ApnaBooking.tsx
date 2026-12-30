"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ApnaStatus, ApnaQuote } from "@/lib/apna-orders";
import { apnaAction } from "./apna-client";

type Preview = { quote: ApnaQuote; revision: string };
export function ApnaBooking({
  id,
  booking,
}: {
  id: string;
  booking?: ApnaStatus;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview>();
  const [notice, setNotice] = useState("");
  const [courier, setCourier] = useState("");
  const [numbers, setNumbers] = useState("");
  const [busy, setBusy] = useState(false);
  const state = booking?.state ?? "awaiting_admin";
  async function act(action: "quote" | "confirm" | "refresh" | "reconcile") {
    if (busy) return;
    if (
      action === "confirm" &&
      (!preview ||
        !window.confirm(
          "Send a real PKR " +
            preview.quote.due +
            " COD order to ApnaDropship now?",
        ))
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      const result = await apnaAction<Preview>({
        id,
        action,
        revision: preview?.revision,
        courier: courier ? Number(courier) : undefined,
        numbers: numbers.trim().split(/[\s,]+/),
      });
      if (action === "quote") {
        setPreview(result);
        return;
      }
      setPreview(undefined);
      setNotice(
        action === "confirm" ? "Booking confirmed." : "Tracking updated.",
      );
    } catch (e) {
      setPreview(undefined);
      setNotice(
        e instanceof Error ? e.message : "Check the order before retrying.",
      );
    } finally {
      if (action !== "quote") router.refresh();
      setBusy(false);
    }
  }
  const button =
    "rounded-full bg-teal-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
  return (
    <section className="my-3 grid gap-3 rounded-2xl border border-teal-100 bg-teal-50 p-4 text-sm">
      <strong>ApnaDropship · {state.replaceAll("_", " ")}</strong>
      {state === "awaiting_admin" && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="number"
              min="1"
              aria-label="Optional courier ID"
              placeholder="Courier ID (optional)"
              disabled={busy}
              className="w-48 rounded-xl border bg-white px-3 py-2"
              value={courier}
              onChange={(e) => {
                setCourier(e.target.value);
                setPreview(undefined);
              }}
            />
            <button
              className={button}
              disabled={busy}
              onClick={() => act("quote")}
            >
              Check COD quote
            </button>
          </div>
          {preview ? (
            <div className="grid gap-3">
              <div className="flex flex-wrap gap-4">
                {(
                  [
                    ["Collect", preview.quote.due],
                    ["Delivery", preview.quote.delivery],
                    ["Tax", preview.quote.tax],
                    ["Break-even", preview.quote.minimum],
                    ["Est. profit", preview.quote.profit],
                  ] as const
                ).map(
                  ([label, value]) =>
                    value !== undefined && (
                      <span key={label}>
                        {label} <b>PKR {value.toLocaleString("en-PK")}</b>
                      </span>
                    ),
                )}
              </div>
              {preview.quote.parcels !== undefined && (
                <span>Parcels · {preview.quote.parcels}</span>
              )}
              <button
                disabled={busy}
                className={button + " justify-self-start"}
                onClick={() => act("confirm")}
              >
                Confirm &amp; send to ApnaDropship
              </button>
            </div>
          ) : (
            <p>
              Checking a quote does not place an order or share customer
              details.
            </p>
          )}
        </>
      )}
      {state === "booked" && (
        <>
          {booking?.parcels?.map((p) => (
            <p key={p.number} className="break-all">
              {[p.number, p.status, p.carrier, p.tracking]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ))}
          <button
            className={button + " justify-self-start"}
            disabled={busy}
            onClick={() => act("refresh")}
          >
            Refresh tracking
          </button>
        </>
      )}
      {(state === "check_supplier" || state === "sending") && (
        <>
          <p className="break-words">
            Do not resend. Check {booking?.ref} in ApnaDropship. If still
            unconfirmed after one minute, enter all matching parcel order
            numbers to verify them.
          </p>
          <input
            value={numbers}
            onChange={(e) => setNumbers(e.target.value)}
            placeholder="Order numbers, comma separated"
            className="rounded-lg border p-2"
          />
          <button
            className={button + " justify-self-start"}
            disabled={busy || !numbers.trim()}
            onClick={() => act("reconcile")}
          >
            Verify existing parcels
          </button>
        </>
      )}
      <span aria-live="polite">{busy ? "Checking…" : notice}</span>
    </section>
  );
}
