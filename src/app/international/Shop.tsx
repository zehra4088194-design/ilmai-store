"use client";
import PrintEditor, { type EditorHandle } from "./PrintEditor";
import type { PrintSetting } from "@/lib/gelato-design";
import { StoreBrand } from "@/components/store/brand";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef, useCallback } from "react";
import { getTurnstileToken } from "@/lib/recaptcha-client";
import type { PrintOrder } from "@/lib/gelato";
const btn =
  "rounded-full bg-teal-800 px-6 py-3 text-sm font-bold text-white disabled:opacity-40";
const money = (n: number) => "PKR " + (n / 100).toFixed(2);
type Listing = { id: string; title: string; soldOut:boolean; design?: PrintSetting; preview: string };
type Receipt = {
  id: string;
  title: string;
  state: string;
  tracking: PrintOrder["tracking"];
  total: number;
  customization?: number;
  env: string;
};
async function call(data: { action: string; id: string; address?: object; designVersion?: string; turnstileToken?: string }, artwork?: Blob) {
  const form = artwork ? new FormData() : null;
  if (form && artwork) {
    form.set("action", data.action);
    form.set("id",data.id);
    form.set("turnstileToken",data.turnstileToken ?? "");
    form.set("artwork",artwork,"design.png");
  }
  const r = await fetch("/api/international", {
    method: "POST",
    headers: form ? { "x-store-action": "gelato" } : { "content-type": "application/json", "x-store-action": "gelato" },
    body: form ?? JSON.stringify(data),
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
  const editor = useRef<EditorHandle>(null);
  const [custom, setCustom] = useState(false);
  const [selected, setSelected] = useState<Listing>(),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [quote, setQuote] = useState<{
      id: string;
      artwork?: Blob;
      customization?: number;
      goods: number;
      freight: number;
      total: number;
      name: string;
    }>();
  const router = useRouter(),
    seen = useRef(false);
  const run = useCallback(
    async (action: string, id: string, address?: object, design?: PrintSetting, artwork?: Blob) => {
      setBusy(true);
      setNotice("");
      try {
        // Freeze the exact preview locally for the quote. Any edit drops that
        // quote. Only the payment request uploads the finished print file.
        if (design && !editor.current) throw Error("Check your preview first.");
        const file = design ? await editor.current!.exportPrint() : undefined;
        const data = await call({
          designVersion: design?.spec.version,
          action,
          id,
          address,
          turnstileToken:
            action === "pay" ? await getTurnstileToken("checkout") : undefined,
        }, artwork);
        if (action === "quote") {
          if (!!file !== (data.customization !== undefined)) throw Error("Please refresh the product and retry.");
          setQuote({...data, artwork:file});
        }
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
    <main className="mx-auto max-w-6xl space-y-7 px-4 py-8 sm:px-6">
      <StoreBrand />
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
              {p.design && <p className="text-sm font-semibold text-teal-800">Personalize with a photo or name · {p.design.spec.feeCents ? "+$" + (p.design.spec.feeCents / 100).toFixed(2) : "Free"}</p>}
              {p.soldOut ? <p className="font-bold text-slate-600">Currently sold out</p> : signed ? (
                <button
                  className={btn}
                  disabled={busy}
                  onClick={() => {
                    setCustom(false);
                    setSelected(p);
                    setQuote(undefined);
                    setNotice("");
                  }}
                >
                  {p.design ? "Choose your design" : "Check price & delivery"}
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
        <section className="mx-auto max-w-4xl space-y-5 rounded-3xl border bg-white p-4 shadow-sm sm:p-7">
          <button disabled={busy} onClick={() => { setSelected(undefined); setQuote(undefined); setNotice(""); }}>
            ← Back to products
          </button>
          <h2 className="text-xl font-bold">{selected.title}</h2>
          {selected.design && <>
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1.5 text-sm" role="group" aria-label="Print option">
              {[false,true].map(option => (
                <button type="button" key={String(option)} disabled={busy} aria-pressed={custom === option}
                  className="rounded-xl p-3 font-bold text-slate-700 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
                  onClick={() => {
                    if (option !== custom) { setCustom(option); setNotice(""); setQuote(undefined); }
                  }}>
                  {option ? "Customize yours" : "Ready-made"}
                  <span className="mt-1 block text-xs font-medium">
                    {option ? (selected.design!.spec.feeCents ? "+USD " + (selected.design!.spec.feeCents / 100).toFixed(2) : "Free") : "Original design"}
                  </span>
                </button>
              ))}
            </div>
            <div hidden={!custom}>
              <PrintEditor editor={editor} setting={selected.design} disabled={busy || !custom}
                changed={() => { setQuote(undefined); setNotice(""); }} />
            </div>
          </>}
          {!custom && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img className="mx-auto max-h-72 max-w-full rounded-xl object-contain" src={selected.preview} alt={selected.title} />
          )}
          <h3 className="border-t pt-5 text-lg font-bold">Delivery details</h3>
          <form
            onChange={() => setQuote(undefined)}
            onSubmit={(e) => {
              e.preventDefault();
              setQuote(undefined);
              void run(
                "quote",
                selected.id,
                Object.fromEntries(new FormData(e.currentTarget)),
                custom ? selected.design : undefined,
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
              <button className={btn}>{busy ? "Please wait…" : "Get quote"}</button>
            </fieldset>
          </form>
          {quote && (
            <div className="space-y-2 border-t pt-3">
              <p>Item · {money(quote.goods)}</p>
              {quote.customization !== undefined && <p>Customization · {money(quote.customization)}</p>}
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
                onClick={() => run("pay", quote.id, undefined, undefined, quote.artwork)}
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
              {o.customization !== undefined && <p>Personalized · {money(o.customization)} customization included</p>}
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
