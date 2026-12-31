"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import DesignSettings from "./DesignSettings";
import type { PrintSetting } from "@/lib/gelato-design";
import CatalogPicker from "./CatalogPicker";
import Link from "next/link";
import type { Product, PrintOrder } from "@/lib/gelato";
const btn =
  "rounded-xl bg-teal-800 px-4 py-3 text-sm font-bold text-white disabled:opacity-40";
const box = "rounded-2xl bg-white p-5 shadow-sm space-y-4";
const input = "block w-full rounded-lg border p-3 mt-1";
export default function Panel({
  products,
  orders,
  env,
  settingsFailed,
  catalogKey,
  configured,
  missing,
  tab,
  page,
}: {
  products: (Omit<Product, "artwork"> & { design?: PrintSetting })[];
  orders: (PrintOrder & { gelato_products: { title: string; uid: string } })[];
  env: string;
  settingsFailed: boolean;
  catalogKey: boolean;
  configured: boolean;
  missing: boolean;
  tab: string;
  page: number;
}) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Record<string,boolean>>({});
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [title, setTitle] = useState(""),
    [suggested, setSuggested] = useState(""),
    [variant, setVariant] = useState("");
  async function run(
    action: string,
    id = "",
    form = new FormData(),
  ) {
    if (busy) return;
    if (
      action === "approve" &&
      !confirm(
        "Send this paid order to Gelato now? Your linked payment method will be charged.",
      )
    )
      return;
    if (
      action === "decline" &&
      !confirm(
        "Decline fulfillment? You must refund the buyer through Safepay separately.",
      )
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      form.set("action", action);
      form.set("id", id);
      const r = await fetch("/api/admin/gelato", {
        method: "POST",
        headers: { "x-store-action": "gelato" },
        body: form,
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setNotice(action === "draft" ? "Draft saved. Review before publishing." : "Updated.");
      if (action === "draft") {
        setVariant("");
        setSuggested("");
        setTitle("");
      }
      router.refresh();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-5 lg:p-10">
      <Link className="float-right text-teal-800" href="/international">
        View international shop ↗
      </Link>
      <h1 className="text-3xl font-bold">Gelato</h1>
      <p>Card payments · {env}{!configured && " · Checkout configuration incomplete"}</p>
      <p className="text-sm text-slate-600">
        You can browse and save drafts independently of card payments.
        Gelato supplies print options. Add your own artwork and cover before publishing.
      </p>
      {missing && (
        <p role="alert">Cannot load store data. Check the Gelato migration.</p>
      )}
      {notice && (
        <p
          role="status"
          className="sticky top-3 z-10 rounded-xl bg-slate-900 p-4 text-white"
        >
          {notice}
        </p>
      )}
      <section className={box}>
        <h2 className="text-xl font-bold">Create a print product</h2>
        {catalogKey ? (
          <CatalogPicker disabled={busy} selected={variant} choose={(id, suggestion) => {
            setVariant(id);
            if (!title.trim() || title === suggested) setTitle(suggestion);
            setSuggested(suggestion);
            setNotice("");
          }} />
        ) : (
          <p role="alert">Set GELATO_API_KEY on the web service in Coolify and redeploy.</p>
        )}
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run("draft", "", new FormData(e.currentTarget));
          }}
        >
          <label className="sm:col-span-2">
            Gelato product UID · select above or paste manually
            <input
              required
              className={input}
              name="uid"
              value={variant}
              disabled={busy}
              onChange={(e) => {
                setVariant(e.target.value);
                if (title === suggested) setTitle("");
                setSuggested("");
              }}
            />
          </label>
          <label>
            Store title including size and color
            <input required className={input} name="title" minLength={2} maxLength={120}
              value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            Markup per product (USD before fees and taxes)
            <input
              className={input}
              type="number"
              required
              min="0"
              step="0.01"
              name="markup"
            />
          </label>
          <label>
            Print-ready file · default print area only
            <input
              className={input}
              type="file"
              key={"art:" + variant}
              name="art"
              required
              accept=".png,.jpg,.jpeg,.pdf"
            />
          </label>
          <label>
            Store preview · JPG or PNG
            <input
              className={input}
              type="file"
              key={"preview:" + variant}
              name="preview"
              required
              accept=".png,.jpg,.jpeg"
            />
          </label>
          <button className={btn} disabled={busy || missing || !catalogKey}>
            Save draft
          </button>
        </form>
      </section>
      <section className={box}>
        <h2 className="text-xl font-bold">Products</h2>
        {settingsFailed && <p role="alert">Could not read print settings. Refresh before editing.</p>}
        {products.map((p) => (
          <div
            key={p.id}
            className="flex flex-wrap items-center gap-4 border-t pt-3"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.preview}
              alt=""
              className="h-16 w-16 rounded object-contain"
            />
            <div className="min-w-0 flex-1 break-words">
              {p.title} · +${(p.markup_cents / 100).toFixed(2)}
              <p className="text-xs">{p.uid}</p>
            </div>
            <label className="relative cursor-pointer rounded-xl border border-teal-800 px-4 py-3 text-sm font-bold text-teal-900 focus-within:ring-2">
              Replace cover
              <input
                type="file"
                accept="image/jpeg,image/png"
                className="sr-only"
                disabled={busy}
                aria-label={"Replace cover for " + p.title}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  e.target.value = "";
                  if (
                    !confirm(
                      "Use this store cover? The print-ready artwork will stay unchanged.",
                    )
                  )
                    return;
                  const form = new FormData();
                  form.set("preview", file);
                  void run("cover", p.id, form);
                }}
              />
            </label>
            <button
              disabled={busy}
              className={btn}
              onClick={() => run(p.published ? "hide" : "publish", p.id)}
            >
              {p.published ? "Unpublish" : "Publish"}
            </button>
            {!settingsFailed && <DesignSettings key={p.design?.spec.version ?? "off"}
              current={p.design} busy={busy} save={form => void run("customize",p.id,form)} />}
          </div>
        ))}
      </section>
      <section id="orders" className={box}>
        <h2 className="text-xl font-bold">Order requests</h2>
        <nav className="flex gap-4">
          {["pending", "payment", "history"].map((t) => (
            <Link
              className={t === tab ? "font-bold underline" : ""}
              key={t}
              href={"?tab=" + t + "#orders"}
            >
              {t}
            </Link>
          ))}
        </nav>
        {!orders.length && <p>No orders here yet.</p>}
        {orders.slice(0, 25).map((o) => (
          <article key={o.id} className="space-y-2 break-words border-t pt-4">
            <strong>
              {o.gelato_products.title} · {o.environment} · {o.state}
            </strong>
            <p>
              {o.id} · {o.recipient.email}
            </p>
            <p>{Object.values(o.recipient).join(" · ")}</p>
            <p>
              PKR {(o.quote.total / 100).toFixed(2)} · Supplier estimate USD{" "}
              {((o.quote.print + o.quote.delivery) / 100).toFixed(2)} ·{" "}
              {o.quote.name}
            </p>
            <p>
              {o.tracker} {o.supplier_id} {o.tracking?.status}{" "}
              {o.tracking?.codes.join(", ")}
            </p>
            {o.quote.design && o.state !== "payment_pending" && (
              <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                <strong>Customer design · +PKR {((o.quote.customization ?? 0) / 100).toFixed(2)}</strong>
                <p>Review the final file before sending it to Gelato.</p>
                <a className="inline-block text-sm font-semibold text-teal-800"
                  href={"/api/admin/gelato/artwork?id=" + o.id} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={"/api/admin/gelato/artwork?id=" + o.id} alt="Customer print file"
                    loading="lazy" className="mb-1 max-h-64 w-full max-w-72 rounded-lg bg-slate-300 object-contain"
                    onLoad={() => setLoaded(v => ({...v,[o.id]:true}))}
                    onError={() => setLoaded(v => ({...v,[o.id]:false}))} />
                  Open full size ↗
                </a>
                {loaded[o.id] === false && <p role="alert">Print file unavailable. Refresh before approval.</p>}
              </div>
            )}
            {o.state === "paid" && (
              <div className="flex gap-3">
                <button
                  disabled={
                    busy || (!!o.quote.design && !loaded[o.id]) || env !== "production" || o.environment !== env
                  }
                  className={btn}
                  onClick={() => run("approve", o.id)}
                >
                  Approve &amp; send to Gelato
                </button>
                <button disabled={busy} onClick={() => run("decline", o.id)}>
                  Decline
                </button>
              </div>
            )}
            {["sending", "review"].includes(o.state) && (
              <p>
                Check the order reference in Gelato before any further action.
              </p>
            )}
            {o.state === "declined" && <p>Verify refund in Safepay.</p>}
            {["payment_pending", "submitted"].includes(o.state) && (
              <button
                disabled={busy}
                className={btn}
                onClick={() => run("refresh", o.id)}
              >
                Refresh status
              </button>
            )}
          </article>
        ))}
        {page > 0 && (
          <Link href={"?tab=" + tab + "&page=" + (page - 1) + "#orders"}>
            Previous{" "}
          </Link>
        )}
        {orders.length > 25 && (
          <Link href={"?tab=" + tab + "&page=" + (page + 1) + "#orders"}>
            Next
          </Link>
        )}
      </section>
    </main>
  );
}
