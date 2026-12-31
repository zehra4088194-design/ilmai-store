"use client";
import { useEffect, useState } from "react";
import { pageSize, type parseCatalogs, type parseVariants } from "@/lib/gelato-catalog";

const field = "block w-full min-w-0 rounded-lg border bg-white p-3";
const button = "rounded-lg border border-teal-700 px-3 py-2 font-semibold text-teal-800 disabled:opacity-40";

export default function CatalogPicker({ disabled, selected, choose }: {
  disabled: boolean;
  selected: string;
  choose: (id: string, title: string) => void;
}) {
  const [catalogs, setCatalogs] = useState<ReturnType<typeof parseCatalogs>>();
  const [page, setPage] = useState<ReturnType<typeof parseVariants>>();
  const [catalog, setCatalog] = useState("");
  const [filter, setFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setLoading(true);
      setError("");
      setPage(undefined);
      const form = new FormData();
      form.set("action", catalog ? "variants" : "catalogs");
      form.set("catalog", catalog);
      form.set("offset", String(offset));
      try {
        const result = await fetch("/api/admin/gelato", {
          method: "POST", headers: { "x-store-action": "gelato" }, body: form, signal,
        });
        const data = await result.json().catch(() => null);
        if (signal.aborted) return;
        if (!result.ok || !Array.isArray(catalog ? data?.variants : data?.catalogs)) {
          setError(data?.error || "The store could not load Gelato. Refresh your admin session and retry.");
        } else if (catalog) setPage(data);
        else setCatalogs(data);
      } catch {
        if (!signal.aborted) setError("Could not reach the store. Check your connection and retry.");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [catalog, offset, reload]);

  const list = catalogs?.catalogs ?? [];
  const choices = list.filter(c =>
    (c.title + " " + c.catalogUid).toLowerCase().includes(filter.trim().toLowerCase()));
  const title = list.find(c => c.catalogUid === catalog)?.title ?? "";
  function browse(id: string, start = 0) {
    setPage(undefined);
    setCatalog(id);
    setOffset(start);
    setError("");
  }
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{catalogs ? list.length + " print catalogs" : "Gelato print catalog"}</strong>
        <button type="button" className={button} disabled={loading}
          onClick={() => { browse(""); setFilter(""); setCatalogs(undefined); setReload(r => r + 1); }}>
          Reload catalogs
        </button>
      </div>
      {!!catalogs?.skipped && <p>{catalogs.skipped} duplicate or invalid entries skipped.</p>}
      {catalogs && !list.length && <p>Gelato returned no catalogs for this key. Check product API access.</p>}
      {list.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <input type="search" aria-label="Filter catalogs" placeholder="Find a catalog, e.g. posters"
            className={field} value={filter} onChange={e => {
              if (catalog) { setCatalog(""); setPage(undefined); setOffset(0); setError(""); }
              setFilter(e.target.value);
            }} />
          <select aria-label="Catalog" value={catalog} className={field} onChange={e => browse(e.target.value)}>
            <option value="">{choices.length ? "Choose a catalog" : "No matching catalog"}</option>
            {choices.map(c => <option key={c.catalogUid} value={c.catalogUid}>{c.title}</option>)}
          </select>
        </div>
      )}
      {loading && <p role="status">{catalog ? "Loading print options…" : "Connecting to Gelato…"}</p>}
      {error && <div role="alert" className="space-y-2 text-red-800">
        <p>{error}</p>
        <button type="button" className={button} onClick={() => setReload(r => r + 1)}>Retry</button>
      </div>}
      {page && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span>Page {offset / pageSize + 1} · {page.variants.length} options</span>
            {offset > 0 && <button className={button} type="button"
              onClick={() => browse(catalog, offset - pageSize)}>Previous</button>}
            {page.hasMore && <button className={button} type="button"
              onClick={() => browse(catalog, offset + pageSize)}>Next</button>}
          </div>
          {page.skipped > 0 && <p>{page.skipped} unavailable, duplicate or invalid options skipped.</p>}
          {!page.variants.length && <p>No usable variants on this page.</p>}
          <div className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">
            {page.variants.map(v => (
              <button key={v.productUid} type="button" aria-pressed={selected === v.productUid}
                className="min-w-0 rounded-xl border bg-white p-3 text-left [overflow-wrap:anywhere] hover:border-teal-600 aria-pressed:border-teal-800 aria-pressed:bg-teal-50"
                onClick={() => choose(v.productUid, (v.label === v.productUid ? title : title + " · " + v.label).slice(0,120))}>
                <strong>{selected === v.productUid ? "✓ " : ""}{v.label}</strong>
                {v.label !== v.productUid && <span className="mt-1 block text-xs text-slate-600">{v.productUid}</span>}
              </button>
            ))}
          </div>
        </>
      )}
      {selected && <p className="break-all font-semibold text-teal-800">Selected UID · {selected}</p>}
    </fieldset>
  );
}
