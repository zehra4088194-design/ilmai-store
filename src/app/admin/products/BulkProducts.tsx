"use client";
import Link from "next/link";
import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { filterRows, keyOf, toggleSet, type Row } from "@/lib/bulk";

export function BulkProducts({ rows }: { rows: Row[] }) {
  const [selected, select] = useState(new Set<string>()),
    [query, search] = useState(""),
    [source, filter] = useState(""),
    [status, setStatus] = useState(""),
    [brand, setBrand] = useState(""),
    [notice, tell] = useState(""),
    [busy, wait] = useState(false),
    [page, setPage] = useState(1),
    [errors, setErrors] = useState<string[]>([]);
  const router = useRouter();
  const filtered = useMemo(
    () => filterRows(rows, query, source, status, brand),
    [rows, query, source, status, brand],
  );
  const pages = Math.max(Math.ceil(filtered.length / 40), 1),
    current = Math.min(pages, page);
  const visible = filtered.slice((current - 1) * 40, current * 40);
  const chosen = rows.filter((p) => selected.has(keyOf(p)));
  const hidden =
    chosen.length - filtered.filter((p) => selected.has(keyOf(p))).length;
  const brands = Array.from(
    new Set(rows.map((p) => p.label).filter(Boolean)),
  ).sort();
  const sources = Array.from(new Set(rows.map((p) => p.group))).sort();
  const btn =
    "rounded-full border px-4 py-2.5 text-sm font-bold disabled:opacity-40";
  const all =
    filtered.length > 0 && filtered.every((p) => selected.has(keyOf(p)));
  async function run(action: "published" | "draft" | "delete") {
    const label =
      action === "published"
        ? "Publish"
        : action === "draft"
          ? "Move to draft"
          : "Permanently delete";
    if (
      busy ||
      !chosen.length ||
      !confirm(
        label +
          " " +
          chosen.length +
          " products? " +
          (hidden ? hidden + " are outside the current filters. " : "") +
          (action === "delete"
            ? "This cannot be undone. Products linked to orders will be skipped."
            : ""),
      )
    )
      return;
    wait(true);
    setErrors([]);
    tell("");
    const done = new Set<string>(),
      issues: string[] = [];
    try {
      for (let i = 0; i < chosen.length; i += 40) {
        const chunk = chosen.slice(i, i + 40);
        tell(
          "Processing " +
            (i + 1) +
            "–" +
            (i + chunk.length) +
            " of " +
            chosen.length,
        );
        const response = await fetch("/api/admin/products/bulk", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-store-action": "products-bulk",
          },
          body: JSON.stringify({
            action,
            confirmDelete: action === "delete" ? true : undefined,
            items: chunk.map(({ source, id, status }) => ({
              source,
              id,
              status,
            })),
          }),
        });
        const body = await response.json();
        if (!response.ok) throw Error(body.error);
        for (const p of chunk) {
          const result = body.result.find(
            (r: { key: string }) => r.key === keyOf(p),
          );
          if (result && !result.error) done.add(keyOf(p));
          else issues.push(p.title + " · " + (result?.error || "Check status"));
        }
      }
    } catch {
      issues.push(
        "Interrupted. Refresh to verify before repeating any action.",
      );
    } finally {
      select(new Set(chosen.map(keyOf).filter((k) => !done.has(k))));
      tell(
        done.size +
          " completed · " +
          (chosen.length - done.size) +
          " remaining",
      );
      setErrors(issues);
      router.refresh();
      wait(false);
    }
  }
  return (
    <section className="mt-8 rounded-3xl border bg-white shadow-sm">
      <fieldset disabled={busy}>
        <div className="flex flex-wrap gap-2 p-4" onChange={() => setPage(1)}>
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search name, category or supplier"
            value={query}
            onChange={(e) => search(e.target.value)}
            className="min-w-48 flex-1 rounded-xl border p-3"
          />
          <select
            className="rounded-xl border p-2"
            aria-label="Source"
            value={source}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All sources</option>
            {sources.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            className="rounded-xl border p-2"
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Any status</option>
            {["published", "draft", "archived"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          {!!brands.length && (
            <select
              className="max-w-56 rounded-xl border p-2"
              aria-label="Company or brand"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
            >
              <option value="">All companies & brands</option>
              {brands.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          )}
        </div>
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-y bg-slate-50 p-4 text-sm">
          <label className="mr-2 font-semibold">
            <input
              className="size-4 accent-teal-800"
              type="checkbox"
              checked={all}
              onChange={() => select(toggleSet(selected, filtered, !all))}
            />{" "}
            Select all {filtered.length} matches
          </label>
          <span className="mr-auto">
            {chosen.length} selected
            {hidden > 0 ? " · " + hidden + " outside filters" : ""}
          </span>
          <button className={btn} onClick={() => select(new Set())}>
            Clear
          </button>
          <button
            disabled={!chosen.length}
            className={btn + " bg-teal-800 text-white"}
            onClick={() => run("published")}
          >
            Publish
          </button>
          <button
            disabled={!chosen.length}
            className={btn}
            onClick={() => run("draft")}
          >
            Move to draft
          </button>
          <button
            disabled={!chosen.length}
            className={btn + " text-red-700"}
            onClick={() => run("delete")}
          >
            Delete
          </button>
        </div>
      </fieldset>
      {notice && (
        <p role="status" className="p-4 font-bold text-teal-800">
          {notice}
        </p>
      )}
      {!!errors.length && (
        <details className="px-4 pb-4 text-sm text-red-800">
          <summary>Review skipped items ({errors.length})</summary>
          {errors.map((v, i) => (
            <p key={i}>{v}</p>
          ))}
        </details>
      )}
      {visible.map((p) => (
        <div
          key={keyOf(p)}
          className="flex items-center gap-3 border-b px-4 py-4 text-sm hover:bg-slate-50"
        >
          <input
            type="checkbox"
            disabled={busy}
            aria-label={"Select " + p.title}
            checked={selected.has(keyOf(p))}
            className="size-5 shrink-0 accent-teal-800"
            onChange={(e) => select(toggleSet(selected, [p], e.target.checked))}
          />
          <Link
            href={p.url}
            prefetch={false}
            className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_10rem_7rem] sm:items-center"
          >
            <span className="min-w-0 break-words font-bold">
              {p.title}
              <small className="block text-xs font-normal text-slate-500">
                {[p.group, p.label, p.info].filter(Boolean).join(" · ")}
              </small>
            </span>
            <span>
              {p.price}
              <small className="block text-slate-600">{p.stock}</small>
            </span>
            <span className="font-bold capitalize text-teal-800">
              {p.group === "Seller" && p.status === "draft"
                ? "Review draft"
                : p.status}
            </span>
          </Link>
          <Link
            className="p-2 font-semibold text-slate-600"
            href={p.live}
            title="View storefront"
          >
            ↗
          </Link>
        </div>
      ))}
      {!filtered.length && <p className="p-6">No matches.</p>}
      <footer className="flex items-center justify-between p-4 text-sm">
        <button
          className={btn}
          disabled={busy || current <= 1}
          onClick={() => setPage(current - 1)}
        >
          Previous
        </button>
        {current} / {pages}
        <button
          className={btn}
          disabled={busy || current >= pages}
          onClick={() => setPage(current + 1)}
        >
          Next
        </button>
      </footer>
    </section>
  );
}
