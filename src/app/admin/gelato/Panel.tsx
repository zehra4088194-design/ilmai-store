"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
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
  configured,
  missing,
  tab,
  page,
}: {
  products: Omit<Product, "artwork">[];
  orders: (PrintOrder & { gelato_products: { title: string; uid: string } })[];
  env: string;
  configured: boolean;
  missing: boolean;
  tab: string;
  page: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [list, setList] = useState<{ catalogUid: string; title: string }[]>([]),
    [catalog, setCatalog] = useState(""),
    [offset, setOffset] = useState(0),
    [variants, setVariants] = useState<{ productUid: string }[]>([]),
    [variant, setVariant] = useState("");
  async function run(
    action: string,
    id = "",
    form = new FormData(),
    start = 0,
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
      form.set("catalog", catalog);
      form.set("offset", String(start));
      const r = await fetch("/api/admin/gelato", {
        method: "POST",
        headers: { "x-store-action": "gelato" },
        body: form,
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      if (d.catalogs) setList(d.catalogs);
      else if (d.variants) {
        setVariants(d.variants);
        setOffset(start);
        setVariant("");
        if (!d.variants.length) setNotice("No more variants.");
      } else {
        setNotice(
          action === "draft"
            ? "Draft saved. Review before publishing."
            : "Updated.",
        );
        router.refresh();
      }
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
      <p>
        Payment mode · {env}{" "}
        {configured ? "" : " · Check Gelato and Safepay keys"}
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
        <button className={btn} disabled={busy} onClick={() => run("catalogs")}>
          Load Gelato catalog
        </button>
        {list.length > 0 && (
          <>
            <select
              aria-label="Catalog"
              className={input}
              value={catalog}
              disabled={busy}
              onChange={(e) => {
                setCatalog(e.target.value);
                setVariant("");
                setVariants([]);
                setOffset(0);
              }}
            >
              <option value="">Choose a catalog</option>
              {list.map((c) => (
                <option key={c.catalogUid} value={c.catalogUid}>
                  {c.title}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <button
                className={btn}
                disabled={busy || !catalog}
                onClick={() => run("variants")}
              >
                Browse variants
              </button>
              {offset > 0 && (
                <button
                  disabled={busy}
                  onClick={() => run("variants", "", undefined, offset - 30)}
                >
                  Previous
                </button>
              )}
              {variants.length === 30 && (
                <button
                  disabled={busy}
                  onClick={() => run("variants", "", undefined, offset + 30)}
                >
                  Next 30
                </button>
              )}
            </div>
            {variants.length > 0 && (
              <select
                aria-label="Product variant"
                className={input}
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
              >
                <option value="">Select a variant</option>
                {variants.map((v) => (
                  <option key={v.productUid}>{v.productUid}</option>
                ))}
              </select>
            )}
          </>
        )}
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run("draft", "", new FormData(e.currentTarget));
          }}
        >
          <label className="sm:col-span-2">
            Gelato product UID
            <input
              required
              className={input}
              name="uid"
              value={variant}
              onChange={(e) => setVariant(e.target.value)}
            />
          </label>
          <label>
            Store title including size and color
            <input required className={input} name="title" maxLength={120} />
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
              name="preview"
              required
              accept=".png,.jpg,.jpeg"
            />
          </label>
          <button className={btn} disabled={busy || missing}>
            Save draft
          </button>
        </form>
      </section>
      <section className={box}>
        <h2 className="text-xl font-bold">Products</h2>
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
            {o.state === "paid" && (
              <div className="flex gap-3">
                <button
                  disabled={
                    busy || env !== "production" || o.environment !== env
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
