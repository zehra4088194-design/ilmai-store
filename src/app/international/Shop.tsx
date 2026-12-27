"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef, useCallback } from "react";
import { getTurnstileToken } from "@/lib/recaptcha-client";
import type { PrintOrder } from "@/lib/gelato";
const btn =
  "rounded-full bg-teal-800 px-6 py-3 text-sm font-bold text-white disabled:opacity-40";
const money = (n: number) => "PKR " + (n / 100).toFixed(2);
type Listing = { id: string; title: string; soldOut:boolean; preview: string };
type Receipt = {
  id: string;
  title: string;
  state: string;
  tracking: PrintOrder["tracking"];
  total: number;
  env: string;
};
async function call(data: object) {
  const r = await fetch("/api/international", {
    method: "POST",
    headers: { "content-type": "application/json", "x-store-action": "gelato" },
    body: JSON.stringify(data),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
export default function Shop({
  products,
  orders,
  available,
  signed,
  sandbox,
  returned,
}: {
  products: Listing[];
  orders: Receipt[];
  available: boolean;
  signed: boolean;
  sandbox: boolean;
  returned?: string;
}) {
  const [selected, setSelected] = useState<Listing>(),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [quote, setQuote] = useState<{
      id: string;
      goods: number;
      freight: number;
      total: number;
      name: string;
    }>();
  const router = useRouter(),
    seen = useRef(false);
  const run = useCallback(
    async (action: string, id: string, address?: object) => {
      setBusy(true);
      setNotice("");
      try {
        const data = await call({
          action,
          id,
          address,
          turnstileToken:
            action === "pay" ? await getTurnstileToken("checkout") : undefined,
        });
        if (action === "quote") setQuote(data);
        if (action === "pay") window.location.assign(data.url);
        if (action === "refresh") router.refresh();
      } catch (e) {
        setNotice(e instanceof Error ? e.message : "Please try again.");
      } finally {
        setBusy(false);
      }
    },
    [router],
  );
  useEffect(() => {
    if (
      returned &&
      !seen.current &&
      orders.some((o) => o.id === returned && o.state === "payment_pending")
    ) {
      seen.current = true;
      void run("refresh", returned);
    }
  }, [returned, orders, run]);
  return (
    <main className="mx-auto max-w-6xl space-y-7 px-5 py-10">
      <p className="text-sm font-bold uppercase tracking-widest text-teal-800">
        IlmAI · International
      </p>
      <nav className="flex flex-wrap gap-2 text-sm font-semibold"><span className="rounded-full bg-slate-900 px-5 py-3 text-white">Custom prints</span><Link href="/international/cj" className="rounded-full border bg-white px-5 py-3 text-teal-800">Shop global products →</Link></nav>
      <h1 className="text-4xl font-bold">Prints made to order</h1>
      <p>
        One item per order. Enter your destination for a live price and shipping
        quote. Card payments in PKR. Import duties may apply.
      </p>
      {!available ? (
        <p>Card checkout is not open yet.</p>
      ) : sandbox ? (
        <p>Admin sandbox · Test cards only. No fulfillment.</p>
      ) : null}
      {notice && (
        <p
          role="alert"
          className="sticky top-4 z-10 rounded-xl bg-slate-900 p-4 text-white"
        >
          {notice}
        </p>
      )}
      {!products.length && <p>New designs are coming soon.</p>}
      {!selected ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <article
              key={p.id}
              className="space-y-4 rounded-2xl border bg-white p-4"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.preview}
                className="aspect-square w-full rounded-xl object-contain"
                alt={p.title}
              />
              <h2 className="text-xl font-bold">{p.title}</h2>
              {p.soldOut ? <p className="font-bold text-slate-600">Currently sold out</p> : signed ? (
                <button
                  className={btn}
                  disabled={busy}
                  onClick={() => {
                    setSelected(p);
                    setQuote(undefined);
                    setNotice("");
                  }}
                >
                  Check price &amp; delivery
                </button>
              ) : (
                <Link href="/login?next=/international">
                  Sign in to check delivery →
                </Link>
              )}
            </article>
          ))}
        </div>
      ) : (
        <section className="max-w-2xl space-y-4 rounded-2xl border bg-white p-6">
          <button disabled={busy} onClick={() => setSelected(undefined)}>
            ← Back to products
          </button>
          <h2 className="text-xl font-bold">{selected.title}</h2>
          <form
            onChange={() => setQuote(undefined)}
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                "quote",
                selected.id,
                Object.fromEntries(new FormData(e.currentTarget)),
              );
            }}
          >
            <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
              {Object.entries({
                firstName: "First name",
                lastName: "Last name",
                addressLine1: "Street and house number",
                city: "City",
                country: "Country code (US, GB, AE…)",
                state: "State or province code",
                postCode: "Postal code",
                phone: "Phone including +country code",
              }).map(([name, label]) => (
                <label key={name}>
                  {label}
                  <input
                    className="mt-1 block w-full rounded-lg border p-3"
                    name={name}
                    required={name !== "state"}
                    maxLength={name === "country" ? 2 : 100}
                  />
                </label>
              ))}
              <p className="text-sm sm:col-span-2">
                Your contact and shipping details will be shared with Gelato for
                this quote and fulfillment.
              </p>
              <button className={btn}>Get quote</button>
            </fieldset>
          </form>
          {quote && (
            <div className="space-y-2 border-t pt-3">
              <p>Item · {money(quote.goods)}</p>
              <p>
                {quote.name} · {money(quote.freight)}
              </p>
              <p className="font-bold">Total · {money(quote.total)}</p>
              <p>
                Valid for 10 minutes. Production starts after payment and store
                approval.
              </p>
              <button
                className={btn}
                disabled={busy || !available}
                onClick={() => run("pay", quote.id)}
              >
                Pay with Safepay
              </button>
            </div>
          )}
        </section>
      )}
      {!!orders.length && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold">Your international orders</h2>
          {orders.map((o) => (
            <article
              className="space-y-2 break-words rounded-xl border bg-white p-4"
              key={o.id}
            >
              <strong>
                {o.title} · {money(o.total)}
              </strong>
              <p>
                {o.env === "sandbox" ? "Test · " : ""}
                {o.id}
              </p>
              <p>
                {o.tracking?.status ??
                  (
                    {
                      paid: "Paid · awaiting store approval",
                      payment_pending: "Awaiting payment verification",
                      sending: "Processing",
                      submitted: "Sent to printer",
                      declined: "Declined · contact support for refund",
                      review: "Under review",
                    } as Record<string, string>
                  )[o.state]}
              </p>
              {o.tracking?.codes.map((c) => (
                <p key={c}>Tracking number · {c}</p>
              ))}
              {["submitted", "payment_pending"].includes(o.state) && (
                <button
                  className="font-bold text-teal-800"
                  disabled={busy}
                  onClick={() => run("refresh", o.id)}
                >
                  Refresh status
                </button>
              )}
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
