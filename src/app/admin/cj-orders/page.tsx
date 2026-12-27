import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { cjEnv } from "@/services/CJOrders";
import type { CJOrder } from "@/lib/cj-order";
import Buttons from "./Buttons";
const tabs = {
  paid: "Awaiting approval",
  payment_pending: "Awaiting payment",
  review: "Needs review",
  submitted: "Sent to CJ",
  declined: "Declined",
  closed: "Closed",
  all: "All",
};
const money = (v: number) => (v / 100).toFixed(2);
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; state?: string; page?: string }>;
}) {
  await requireAdmin();
  const { id, state = "paid", page } = await searchParams;
  const current = Object.hasOwn(tabs, state) ? state : "paid",
    n = Math.max(1, Math.min(100000, Math.floor(Number(page) || 1)));
  let query = db()
    .from("cj_orders")
    .select("*", { count: "exact" })
    .not("state", "in", "(quoted,initializing)");
  if (id) query = query.eq("id", id);
  else if (current === "review")
    query = query.in("state", ["review", "sending"]);
  else if (current !== "all") query = query.eq("state", current);
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range((n - 1) * 20, n * 20 - 1);
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <Link className="font-bold text-teal-800" href="/admin/products/cj">
        ← CJ catalog
      </Link>
      <h1 className="text-4xl font-bold">CJ orders</h1>
      <p>
        Only a confirmed live payment can be sent to CJ. Pay the supplier
        separately in My CJ. Declines require a manual refund in Safepay.
      </p>
      <nav className="flex flex-wrap gap-2">
        {Object.entries(tabs).map(([key, label]) => (
          <Link
            key={key}
            href={"/admin/cj-orders?state=" + key}
            className={
              "rounded-full border px-4 py-2 text-sm font-bold " +
              (!id && current === key ? "bg-slate-900 text-white" : "bg-white")
            }
          >
            {label}
          </Link>
        ))}
      </nav>
      {error ? (
        <p role="alert">Could not read CJ orders.</p>
      ) : !data?.length ? (
        <p>No orders here.</p>
      ) : null}
      {(data ?? []).map((o: CJOrder) => {
        const q = o.quote,
          a = o.recipient;
        return (
          <article
            key={o.id}
            className="space-y-3 break-words rounded-3xl border bg-white p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <strong>
                {o.environment.toUpperCase()} · {o.state.replaceAll("_", " ")}
              </strong>
              <time>
                {new Date(o.created_at).toLocaleString("en-GB", {
                  timeZone: "Asia/Karachi",
                })}{" "}
                PKT
              </time>
            </div>
            <h2 className="text-xl font-bold">
              {q.title} × {o.quantity}
            </h2>
            <p>
              {q.option} · {q.sku} · {q.origin} → {a.country} · {q.name}
            </p>
            <p>
              Order {o.id}
              {o.supplier_id && " · CJ " + o.supplier_id}
            </p>
            <div className="grid gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <p>
                {a.firstName} {a.lastName} · {a.phone}
                <br />
                {a.email}
                <br />
                {a.addressLine1}, {a.city} {a.state} {a.postCode}, {a.country}
              </p>
              <p>
                Checkout PKR {money(q.total)} incl. shipping PKR{" "}
                {money(q.freight)}
                <br />
                CJ estimate USD {money(q.supply)} + {money(q.shipping)} shipping
                <br />
                {o.paid_at ? "Verified " + o.paid_at : "Payment unverified"}
              </p>
            </div>
            {o.tracking && (
              <p>
                Supplier status · {o.tracking.status}{" "}
                {o.tracking.codes.join(", ")}
              </p>
            )}
            {["review", "sending"].includes(o.state) && (
              <p className="text-amber-900">
                Check My CJ by order reference. Reconcile only reads status and
                never creates another order.
              </p>
            )}
            {o.state === "paid" && o.environment === "sandbox" && (
              <p>Test only. Supplier submission disabled.</p>
            )}
            <Buttons
              id={o.id}
              state={o.state}
              live={o.environment === "production" && cjEnv() === "production"}
            />
          </article>
        );
      })}
      {!id && (
        <div className="flex gap-5 font-semibold">
          {n > 1 && (
            <Link href={"?state=" + current + "&page=" + (n - 1)}>
              Previous
            </Link>
          )}
          {(count ?? 0) > n * 20 && (
            <Link href={"?state=" + current + "&page=" + (n + 1)}>Next →</Link>
          )}
        </div>
      )}
    </main>
  );
}
