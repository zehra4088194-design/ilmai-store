"use client";
import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { apnaAction } from "@/components/admin/apna-client";
import type { ApnaPage } from "@/lib/apna";

const field = "mt-1 w-full rounded-xl border bg-white px-3 py-2.5 font-normal";
const button =
  "rounded-full bg-teal-800 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50";
const secondary =
  "rounded-full border bg-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Check the connection and retry.";
type Outcome = { id?: string; checkStock?: boolean; error?: string };
export default function Catalog({
  categories,
}: {
  categories: { id: string; name: string }[];
}) {
  const [query, setQuery] = useState({
    search: "",
    category: "",
    supplier: "",
  });
  const [last, setLast] = useState(query);
  const [data, setData] = useState<ApnaPage>();
  const [margin, setMargin] = useState(0);
  const [delivery, setDelivery] = useState(0);
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [rows, setRows] = useState<Record<number, Outcome>>({});
  const [notice, setNotice] = useState("");
  const eligible =
    data?.products
      .filter((p) => !data.existing[p.id] && !rows[p.id]?.id)
      .map((p) => p.id) ?? [];
  const valid = [margin, delivery].every(
    (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000000,
  );
  async function load(page: number) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      if (!page) {
        const result = await apnaAction<{ status?: string }>({
          action: "check",
        });
        setNotice(
          "API connected" +
            (result.status ? " · Account status " + result.status : "."),
        );
        return;
      }
      const filters = page === 1 ? query : last;
      const result = await apnaAction<ApnaPage>({
        action: "search",
        ...filters,
        supplier: filters.supplier ? Number(filters.supplier) : undefined,
        page,
      });
      setData(result);
      setLast(filters);
      setRows({});
      setSelected([]);
      if (!result.products.length) setNotice("No products found on this page.");
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function importSelected() {
    if (!selected.length || busy || !valid) return;
    setBusy(true);
    const failed = [];
    for (const [i, id] of selected.entries()) {
      setNotice(
        "Importing " +
          (i + 1) +
          " of " +
          selected.length +
          " · Keep this page open",
      );
      if (i) await new Promise((resolve) => setTimeout(resolve, 1100));
      try {
        const result = await apnaAction<Outcome>({
          action: "import",
          id,
          margin,
          delivery,
          categoryIds: category ? [category] : [],
        });
        setRows((old) => ({ ...old, [id]: result }));
      } catch (e) {
        failed.push(id);
        setRows((old) => ({ ...old, [id]: { error: message(e) } }));
      }
    }
    setNotice(
      selected.length -
        failed.length +
        " ready to review · " +
        failed.length +
        " failed",
    );
    setSelected(failed);
    setBusy(false);
  }
  return (
    <main className="mx-auto grid max-w-6xl gap-6 p-5 text-slate-900 lg:p-10">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm font-bold text-teal-800">
        <Link href="/admin/products">← Products</Link>
        <Link href="/admin/supplier-stock">Supplier stock →</Link>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-teal-800">
            Pakistan · Cash on delivery
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight">
            ApnaDropship
          </h1>
        </div>
        <button className={secondary} disabled={busy} onClick={() => load(0)}>
          Test connection
        </button>
      </div>
      <p className="max-w-3xl text-sm leading-relaxed text-slate-600">
        Import selected products as drafts. Review prices, photos and stock
        before publishing. Orders wait in{" "}
        <Link
          className="font-bold text-teal-800 underline"
          href="/admin/requests"
        >
          Requests
        </Link>{" "}
        until you approve the COD quote.
      </p>
      <fieldset
        disabled={busy}
        className="grid min-w-0 gap-5 rounded-3xl border bg-white p-5 text-sm font-semibold shadow-sm"
      >
        <form
          className="grid items-end gap-3 md:grid-cols-[2fr_1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void load(1);
          }}
        >
          <label>
            Product or SKU
            <input
              className={field}
              type="search"
              value={query.search}
              placeholder="Browse all products"
              onChange={(e) => setQuery({ ...query, search: e.target.value })}
            />
          </label>
          <label>
            Supplier category
            <input
              className={field}
              value={query.category}
              placeholder="Category name"
              onChange={(e) => setQuery({ ...query, category: e.target.value })}
            />
          </label>
          <label>
            Supplier ID
            <input
              className={field}
              type="number"
              min={1}
              placeholder="All"
              value={query.supplier}
              onChange={(e) => setQuery({ ...query, supplier: e.target.value })}
            />
          </label>
          <button className={button}>Search</button>
        </form>
        <div className="grid gap-3 border-t pt-4 md:grid-cols-3">
          <label>
            Markup per unit (PKR)
            <input
              className={field}
              type="number"
              min={0}
              value={margin}
              onChange={(e) => setMargin(Number(e.target.value))}
            />
          </label>
          <label>
            Store delivery fee (PKR)
            <input
              className={field}
              type="number"
              min={0}
              value={delivery}
              onChange={(e) => setDelivery(Number(e.target.value))}
            />
          </label>
          <label>
            Store category
            <select
              className={field}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">Choose when editing</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs font-normal text-slate-600">
          Include supplier delivery and tax in your pricing. Store charges one
          delivery fee per cart. Unknown quantities start at zero.
        </p>
        {!valid && <p>Use whole amounts between 0 and 1,000,000 PKR.</p>}
      </fieldset>
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            className={secondary}
            disabled={busy || !eligible.length}
            onClick={() =>
              setSelected(selected.length === eligible.length ? [] : eligible)
            }
          >
            {selected.length && selected.length === eligible.length
              ? "Clear selection"
              : "Select page"}
          </button>
          <button
            className={button}
            disabled={!valid || !selected.length || busy}
            onClick={importSelected}
          >
            Import {selected.length} as drafts
          </button>
        </div>
      )}
      <div aria-live="polite" className="text-sm font-semibold">
        {notice || (busy ? "Connecting…" : "")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {data?.products.map((p) => {
          const row = rows[p.id],
            linked = data.existing[p.id] ?? row?.id;
          return (
            <article
              key={p.id}
              className="flex flex-col gap-3 overflow-hidden rounded-2xl border bg-white p-3 text-sm shadow-sm"
            >
              <div className="relative grid aspect-square place-items-center overflow-hidden rounded-xl bg-slate-50">
                {p.image ? (
                  <Image
                    unoptimized
                    src={p.image}
                    alt={p.title}
                    fill
                    className="object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  "No preview"
                )}
              </div>
              <p className="text-xs text-slate-500">
                APNA-{p.id} ·{" "}
                {p.stock === undefined
                  ? "Check variant stock"
                  : p.stock + " in stock"}
              </p>
              <h2 className="grow font-bold">{p.title}</h2>
              {p.priceMinor && (
                <p>
                  From PKR {p.priceMinor / 100}{" "}
                  <b className="text-teal-800">
                    → {p.priceMinor / 100 + margin}
                  </b>
                </p>
              )}
              {row?.error && (
                <p role="alert" className="text-red-700">
                  {row.error}
                </p>
              )}
              {row?.checkStock && (
                <p className="text-amber-800">
                  Check quantities before publishing.
                </p>
              )}
              {linked ? (
                <Link
                  href={"/admin/products/" + linked}
                  className="font-bold text-teal-800"
                >
                  Review product →
                </Link>
              ) : (
                <label className="flex cursor-pointer gap-2 rounded-xl bg-teal-50 p-3 font-bold text-teal-900">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={selected.includes(p.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, p.id]
                          : selected.filter((n) => n !== p.id),
                      )
                    }
                  />{" "}
                  Select product
                </label>
              )}
            </article>
          );
        })}
      </div>
      {data && (
        <nav className="flex items-center justify-between">
          <button
            className={secondary}
            disabled={busy || data.page === 1}
            onClick={() => load(data.page - 1)}
          >
            ← Previous
          </button>
          <span>Page {data.page}</span>
          <button
            className={secondary}
            disabled={busy || !data.more}
            onClick={() => load(data.page + 1)}
          >
            Next →
          </button>
        </nav>
      )}
    </main>
  );
}
