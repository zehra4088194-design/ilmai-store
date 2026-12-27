"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
type Category = { id: string; name: string };
type Summary = {
  company_id: string | null;
  company: string | null;
  category_id: string;
  category: string;
  total: number;
};
type Job = Summary & {
  id: string;
  brand: string | null;
  brand_id: string | null;
  added: number;
  skipped: number;
  existing: number;
  origin: string;
  note: string | null;
  status: string;
};
const input = "mt-1 w-full rounded-xl border p-2 text-sm";
const btn =
  "rounded-xl bg-slate-900 px-3 py-2 text-sm font-bold text-white disabled:opacity-50";
async function api(body: object) {
  const r = await fetch("/api/admin/cj/import", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-store-action": "cj-admin",
    },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.error);
  return d;
}
export function GroupImport({
  pid,
  origin,
  markup,
  categories,
}: {
  pid: string;
  origin: string;
  markup: string;
  categories: Category[];
}) {
  const [open, expand] = useState(false),
    [brand, setBrand] = useState(false),
    [id, setId] = useState(""),
    [name, setName] = useState(""),
    [cat, setCat] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, tell] = useState(""),
    [group, set] = useState<Summary>();
  const router = useRouter();
  async function run() {
    if (
      group &&
      !confirm(
        "Queue up to " +
          group.total +
          " drafts from " +
          (group.company || name) +
          " in " +
          group.category +
          "? Existing products will be skipped.",
      )
    )
      return;
    setBusy(true);
    tell("");
    try {
      const r = await api({
        action: group ? "start" : "preview",
        pid,
        origin,
        ...(brand ? { brand: { id, name } } : {}),
        ...group,
        store_category: cat || null,
        markup: Math.round(Number(markup) * 100),
      });
      if (!group) set(r);
      else {
        set(undefined);
        tell("Queued. See Company & brand imports for progress.");
        router.refresh();
      }
    } catch (e) {
      tell(e instanceof Error ? e.message : "Please retry.");
      set(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="border-t pt-2">
      <button
        className="text-left font-bold text-teal-800"
        onClick={() => expand(!open)}
      >
        Import company / brand {open ? "−" : "+"}
      </button>
      {open && (
        <fieldset className="mt-2 grid gap-2" disabled={busy}>
          <select
            className={input}
            aria-label="Import source"
            value={brand ? "brand" : "supplier"}
            onChange={(e) => {
              setBrand(e.target.value === "brand");
              set(undefined);
              tell("");
            }}
          >
            <option value="supplier">This supplier</option>
            <option value="brand">CJ brand ID</option>
          </select>
          <small>Only this product’s CJ category · {origin}</small>
          {brand && (
            <>
              <label>
                CJ brand ID
                <input
                  inputMode="numeric"
                  value={id}
                  className={input}
                  onChange={(e) => {
                    setId(e.target.value);
                    set(undefined);
                  }}
                />
              </label>
              <label>
                Brand label
                <input
                  className={input}
                  maxLength={120}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    set(undefined);
                  }}
                />
              </label>
              <small>
                Requires CJ’s legacy brand filter. Verify the drafts before
                publishing.
              </small>
            </>
          )}
          <label>
            Store category
            <select
              className={input}
              value={cat}
              onChange={(e) => setCat(e.target.value)}
            >
              <option value="">Use CJ category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {group && (
            <div className="break-words rounded-lg bg-teal-50 p-2">
              <strong>{group.company || name}</strong>
              <p>{group.category}</p>
              <p>
                {group.total} matches · USD {markup} markup each
              </p>
            </div>
          )}
          <button
            className={btn}
            disabled={
              !markup ||
              Number(markup) < 0 ||
              Number(markup) > 10000 ||
              (brand && (!name.trim() || !/^\d{1,19}$/.test(id)))
            }
            onClick={run}
          >
            {busy ? "Checking…" : group ? "Queue drafts" : "Preview matches"}
          </button>
          <p role="status">{notice}</p>
        </fieldset>
      )}
    </div>
  );
}
export function Jobs({ jobs }: { jobs: Job[] }) {
  const [busy, setBusy] = useState(false),
    [notice, tell] = useState("");
  const router = useRouter();
  async function act(id: string, action: string) {
    if (
      action === "stop" &&
      !confirm("Stop this import? Existing drafts will stay.")
    )
      return;
    setBusy(true);
    tell("");
    try {
      await api({ id, action });
      router.refresh();
    } catch (e) {
      tell(e instanceof Error ? e.message : "Reload to check progress.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-2xl border bg-white p-5">
      <div className="flex justify-between gap-2">
        <h2 className="text-lg font-bold">Company &amp; brand imports</h2>
        <button
          className="text-sm font-bold text-teal-800"
          onClick={() => router.refresh()}
        >
          Refresh progress
        </button>
      </div>
      <p className="text-sm">
        Runs in the background each minute. You can close the page. Pausing
        allows the current product to finish.
      </p>
      {jobs.map((j) => (
        <div key={j.id} className="space-y-2 border-t pt-3 text-sm">
          <strong>
            {j.company || j.brand} · {j.category} · {j.origin} · {j.status}
          </strong>
          <p>
            {j.added} drafts · {j.existing} existing · {j.skipped} skipped ·{" "}
            {j.total} matches
          </p>
          {j.note && <p>{j.note}</p>}
          {["queued", "paused"].includes(j.status) && (
            <div className="flex gap-3">
              <button
                className={btn}
                disabled={busy}
                onClick={() =>
                  act(j.id, j.status === "queued" ? "pause" : "resume")
                }
              >
                {j.status === "queued" ? "Pause" : "Resume"}
              </button>
              <button
                className="text-red-700"
                disabled={busy}
                onClick={() => act(j.id, "stop")}
              >
                Stop
              </button>
            </div>
          )}
        </div>
      ))}
      <p role="status">{notice}</p>
    </section>
  );
}
