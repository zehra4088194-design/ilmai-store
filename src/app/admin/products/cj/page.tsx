import { Jobs } from "./Batch";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { coverUrl } from "@/services/CJCatalog";
import { Catalog, Card } from "./Catalog";

export default async function CJPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; item?: string }>;
}) {
  await requireAdmin();
  const page = Math.max(
    1,
    Math.min(100000, Math.floor(Number((await searchParams).page) || 1)),
  );
  const item = (await searchParams).item;
  const client = db(),
    [items, settings] = await Promise.all([
      item && /^[a-fA-F0-9-]{36}$/.test(item)
        ? client
            .from("cj_products")
            .select("*", { count: "exact" })
            .eq("id", item)
        : client
            .from("cj_products")
            .select("*", { count: "exact" })
            .order("created_at", { ascending: false })
            .range((page - 1) * 18, page * 18 - 1),
      client
        .from("cj_settings")
        .select("auto_hide,auto_sync,last_run,report")
        .single(),
    ]);
  const [categories, jobs] = await Promise.all([
    client
      .from("categories")
      .select("id,name")
      .eq("is_active", true)
      .order("name"),
    client
      .from("cj_import_jobs")
      .select(
        "id,company,company_id,brand,brand_id,category,category_id,status,origin,added,skipped,existing,total,note",
      )
      .order("status", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-9 md:px-9">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-teal-800">
            International · Dropshipping
          </p>
          <h1 className="mt-2 text-4xl font-bold">CJ catalog</h1>
        </div>
        <Link
          className="rounded-full bg-slate-900 px-5 py-3 font-bold text-white"
          href="/admin/cj-orders"
        >
          Review CJ orders →
        </Link>
      </div>
      {!process.env.CJ_API_KEY?.trim() && (
        <p role="alert">Add CJ_API_KEY to the web service and redeploy.</p>
      )}
      {items.error || settings.error ? (
        <p role="alert">CJ tables unavailable. Check the Store migration.</p>
      ) : (
        <>
          {!!jobs.data?.length && <Jobs jobs={jobs.data} />}
          <Catalog
            settings={settings.data}
            categories={categories.data ?? []}
          />
          <h2 className="text-2xl font-bold" id="listings">
            Your listings · {items.count}{" "}
            {item && (
              <Link
                href="/admin/products/cj#listings"
                className="text-sm font-medium text-teal-800"
              >
                View all →
              </Link>
            )}
          </h2>
          {!items.data.length && <p>Your imported drafts will appear here.</p>}
          {await Promise.all(
            items.data.map(async (p) => (
              <Card item={p} key={p.id} cover={await coverUrl(p)} />
            )),
          )}
          <footer className="flex gap-5 font-bold">
            {page > 1 && (
              <Link href={"?page=" + (page - 1) + "#listings"}>← Previous</Link>
            )}
            {(items.count ?? 0) > page * 18 && (
              <Link href={"?page=" + (page + 1) + "#listings"}>Next →</Link>
            )}
          </footer>
        </>
      )}
    </main>
  );
}
