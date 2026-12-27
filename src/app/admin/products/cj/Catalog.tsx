"use client";
import { GroupImport } from "./Batch";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Listing, SearchResult } from "@/lib/cj";

const btn =
  "rounded-full bg-teal-800 px-5 py-2.5 font-bold text-white disabled:opacity-40";
const field =
  "mt-1 block w-full rounded-xl border border-slate-300 bg-white p-3 text-slate-900";
const panel = "rounded-3xl border border-slate-200 bg-white p-5 shadow-sm";
const usd = (v: number) => "$" + (v / 100).toFixed(2);
function Photo({ url }: { url: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      className="aspect-square w-full rounded-xl bg-white object-contain"
      src={url}
    />
  ) : (
    <span>Photo unavailable</span>
  );
}
async function call(body: object) {
  const file = body instanceof FormData;
  const res = await fetch("/api/admin/cj", {
    method: "POST",
    headers: {
      "x-store-action": "cj-admin",
      ...(file ? {} : { "content-type": "application/json" }),
    },
    body: file ? body : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Please retry.");
  return data;
}
function useAction() {
  const router = useRouter(),
    [busy, setBusy] = useState(false),
    [notice, tell] = useState("");
  async function run(work: () => Promise<string>, refresh = true) {
    if (busy) return;
    setBusy(true);
    tell("");
    try {
      tell(await work());
      if (refresh) router.refresh();
    } catch (e) {
      tell(
        e instanceof Error ? e.message : "Reload to check the latest status.",
      );
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, notice };
}
type Settings = {
  auto_sync: boolean;
  auto_hide: boolean;
  last_run: string | null;
  report: {
    updated?: number;
    failed?: number;
    unknown?: number;
    more?: boolean;
  };
};
export function Catalog({
  settings: s,
  categories,
}: {
  settings: Settings;
  categories: { id: string; name: string }[];
}) {
  const { run, busy, notice } = useAction();
  const [keyword, search] = useState(""),
    [origin, setOrigin] = useState("CN"),
    [markup, margin] = useState("5.00");
  const [result, show] = useState<{
    items: SearchResult[];
    page: number;
    pages: number;
    origin: string;
    keyword: string;
  }>();
  const [added, save] = useState<string[]>([]);
  function load(page: number) {
    void run(async () => {
      const r = await call({ action: "search", keyword, origin, page });
      show({ ...r, page, origin, keyword });
      return r.items.length
        ? ""
        : "No results. Change the search or warehouse.";
    }, false);
  }
  return (
    <>
      <div className="rounded-3xl bg-slate-900 p-6 text-white" id="stock">
        <div className="flex flex-wrap items-center gap-5">
          <strong className="mr-auto text-xl">CJ stock · every 15 min</strong>
          {(["auto_sync", "auto_hide"] as const).map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={s[k]}
                disabled={busy}
                onChange={() =>
                  run(async () => {
                    await call({
                      action: "settings",
                      auto_hide: s.auto_hide,
                      auto_sync: s.auto_sync,
                      [k]: !s[k],
                    });
                    return "Settings saved.";
                  })
                }
              />{" "}
              {k === "auto_sync" ? "Auto Sync" : "Auto Hide"}
            </label>
          ))}
          <button
            className={btn}
            disabled={busy}
            onClick={() =>
              run(async () => {
                const r = (await call({ action: "sync" })).report;
                return (
                  r.message ??
                  r.updated +
                    " synced · " +
                    r.failed +
                    " failed · " +
                    r.unknown +
                    " unknown variants"
                );
              })
            }
          >
            Sync Now
          </button>
        </div>
        <p className="mt-3 text-sm text-slate-200">
          {s.last_run
            ? new Date(s.last_run).toLocaleString("en-PK", {
                timeZone: "Asia/Karachi",
              }) +
              " PKT · " +
              s.report.updated +
              " synced · " +
              s.report.failed +
              " failed · " +
              s.report.unknown +
              " unknown variants" +
              (s.report.more ? " · More queued" : "")
            : "No checks yet"}{" "}
          · Manual checks include drafts.
        </p>
      </div>
      <section className={panel}>
        <h2 className="text-xl font-bold">Find products</h2>
        <p className="mt-2 text-sm text-slate-600">
          Choose where the parcel ships from. Tick a product to import a draft
          with its photos and options. Shipping is quoted separately.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(1);
          }}
          className="mt-4 grid items-end gap-4 sm:grid-cols-[1fr_8rem_10rem_auto]"
        >
          <label>
            Product or SKU
            <input
              value={keyword}
              maxLength={160}
              className={field}
              placeholder="Search CJ"
              onChange={(e) => {
                search(e.target.value);
                show(undefined);
              }}
            />
          </label>
          <label>
            Origin
            <input
              className={field}
              value={origin}
              required
              maxLength={2}
              pattern="[A-Z]{2}"
              onChange={(e) => {
                setOrigin(e.target.value.toUpperCase());
                show(undefined);
              }}
            />
          </label>
          <label>
            Markup / unit ($)
            <input
              type="number"
              className={field}
              required
              step=".01"
              min="0"
              max="10000"
              value={markup}
              onChange={(e) => margin(e.target.value)}
            />
          </label>
          <button className={btn} disabled={busy}>
            Search
          </button>
        </form>
        {(busy || notice) && (
          <p
            role="status"
            className="sticky top-2 z-10 mt-4 rounded-xl bg-teal-50 p-3 font-semibold"
          >
            {busy ? "Working with CJ…" : notice}
          </p>
        )}
        {result && (
          <>
            <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {result.items.map((p) => {
                const key = result.origin + ":" + p.pid;
                const checked = added.includes(key);
                return (
                  <article
                    key={p.pid}
                    className={
                      "flex cursor-pointer flex-col gap-3 rounded-2xl border p-3 text-sm " +
                      (checked ? "border-teal-600 bg-teal-50" : "")
                    }
                  >
                    <Photo url={p.image} />
                    <strong className="line-clamp-3">{p.title}</strong>
                    <span className="break-all text-xs text-slate-600">
                      {p.sku} · {result.origin}
                    </span>
                    <span className="mt-auto font-semibold">
                      USD {p.price || "See options"}
                    </span>
                    <label>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={
                          busy ||
                          checked ||
                          !markup ||
                          Number(markup) < 0 ||
                          Number(markup) > 10000
                        }
                        onChange={() =>
                          run(async () => {
                            await call({
                              action: "import",
                              pid: p.pid,
                              origin: result.origin,
                              markup: Math.round(Number(markup) * 100),
                            });
                            save((old) => [...old, key]);
                            return "Draft added. Review it under Your listings.";
                          })
                        }
                      />{" "}
                      {checked ? "Imported" : "Import draft"}
                    </label>
                    <GroupImport
                      pid={p.pid}
                      origin={result.origin}
                      markup={markup}
                      categories={categories}
                    />
                  </article>
                );
              })}
            </div>
            <div className="mt-4 flex items-center gap-4">
              <button
                className={btn}
                disabled={busy || result.page === 1}
                onClick={() => load(result.page - 1)}
              >
                Previous
              </button>
              Page {result.page}
              <button
                className={btn}
                disabled={busy || result.page >= result.pages}
                onClick={() => load(result.page + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}

export function Card({ item: p, cover }: { item: Listing; cover: string }) {
  const { run, busy, notice } = useAction();
  return (
    <section className={panel}>
      <div className="flex items-center gap-4">
        <div className="w-20 shrink-0">
          <Photo url={cover} />
        </div>
        <div>
          <p className="text-sm font-bold text-teal-800">
            {p.published ? "Published" : "Draft"} · Ships from {p.origin} ·{" "}
            {p.stock_out ? "Sold out" : p.variants.length + " options"} ·{" "}
            {usd(p.markup_cents)} markup
          </p>
          <h3 className="text-lg font-bold">{p.title}</h3>
        </div>
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer font-bold">
          Edit, choose cover &amp; publish
        </summary>
        <fieldset disabled={busy} className="mt-4 space-y-4">
          <div className="flex gap-2 overflow-x-auto">
            {p.images.map((url, index) => (
              <button
                key={url}
                className="w-24 shrink-0 rounded-xl border p-1 text-xs"
                onClick={() =>
                  run(async () => {
                    await call({ action: "image", id: p.id, index });
                    return "Cover updated.";
                  })
                }
              >
                <Photo url={url} />
                {url === cover ? "Cover" : "Set as cover"}
              </button>
            ))}
          </div>
          <label className="block">
            Upload cover · PNG or JPEG, 4 MB max
            <input
              className={field}
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                e.target.value = "";
                void run(async () => {
                  const data = new FormData();
                  data.set("id", p.id);
                  data.set("file", f);
                  await call(data);
                  return "Cover updated.";
                });
              }}
            />
          </label>
          <div className="max-h-56 overflow-auto text-sm">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th>Option / SKU</th>
                  <th>Stock</th>
                  <th>Import cost</th>
                  <th>Retail before shipping</th>
                </tr>
              </thead>
              <tbody>
                {p.variants.map((v) => (
                  <tr key={v.vid} className="border-t">
                    <td className="py-2">
                      {v.name} · {v.sku}
                    </td>
                    <td>{v.stock ?? "Unknown"}</td>
                    <td>{usd(v.cost)}</td>
                    <td>{usd(v.cost + p.markup_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run(async () => {
                await call({
                  action: "edit",
                  id: p.id,
                  fields: {
                    title: f.get("title"),
                    description: f.get("description"),
                    markup_cents: Math.round(Number(f.get("markup")) * 100),
                    published: f.has("published"),
                  },
                });
                return "Listing saved.";
              });
            }}
          >
            <label className="block">
              Product name
              <input
                className={field}
                name="title"
                defaultValue={p.title}
                maxLength={240}
                required
              />
            </label>
            <label className="block">
              Description
              <textarea
                rows={3}
                name="description"
                className={field}
                defaultValue={p.description}
                maxLength={3500}
              />
            </label>
            <label className="block">
              USD markup per unit
              <input
                className={field}
                type="number"
                name="markup"
                defaultValue={p.markup_cents / 100}
                min="0"
                max="10000"
                step=".01"
                required
              />
            </label>
            <label className="mr-5">
              <input
                name="published"
                type="checkbox"
                defaultChecked={p.published}
              />{" "}
              Published
            </label>
            <button className={btn}>Save listing</button>
          </form>
        </fieldset>
      </details>
      <p role="status" className="mt-2 font-semibold">
        {busy ? "Saving…" : notice}
      </p>
    </section>
  );
}
