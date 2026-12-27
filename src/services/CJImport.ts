import "server-only";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { CJError } from "@/lib/cj";
import {
  brandPage,
  companyPage,
  SkipCJ,
  categoryOf,
  companyOf,
  type Group,
} from "@/lib/cj-company";
import { cj } from "./CJClient";
import { importCJ } from "./CJCatalog";

type Job = Group & {
  id: string;
  remaining: string[];
  total: number;
  last_page: boolean;
  page: number;
  origin: string;
  store_category: string | null;
  markup_cents: number;
  added: number;
  existing: number;
  attempts: number;
  skipped: number;
};
async function list(g: Group, origin: string, page: number) {
  const base = { categoryId: g.category_id, countryCode: origin };
  if (g.brand_id) {
    // CJ only documents brandOpenId on the original list API. Never broaden
    // a failed brand query into an unrestricted category or keyword search.
    return brandPage(
      await cj("product/list", {
        ...base,
        brandOpenId: g.brand_id,
        pageNum: String(page),
        pageSize: "20",
      }),
      page,
      g.category_id,
      g.brand_id,
    );
  }
  if (!g.company_id) throw new CJError("Supplier required.");
  return companyPage(
    await cj("product/listV2", {
      ...base,
      supplierId: g.company_id,
      page: String(page),
      size: "100",
    }),
    page,
  );
}
export async function preview(
  pid: string,
  origin: string,
  brand?: { id: string; name: string },
) {
  const raw = await cj("product/query", { pid });
  const g: Group = brand
    ? {
        ...categoryOf(raw, pid),
        brand_id: brand.id,
        brand: brand.name,
        company_id: null,
        company: null,
      }
    : { ...companyOf(raw, pid), brand_id: null, brand: null };
  const first = await list(g, origin, 1);
  if (!first.remaining.length)
    throw new CJError("No matches from this warehouse in this category.");
  return { ...g, ...first };
}
// One short slice per minute. The row lease and conditional checkpoints keep
// workers separate. Replaying a crashed page never overwrites an existing SKU.
export async function processBatch() {
  const client = db(),
    start = Date.now(),
    lease = crypto.randomUUID();
  const q = await client
    .from("cj_import_jobs")
    .select("id")
    .eq("status", "queued")
    .lt("locked_until", new Date().toISOString())
    .order("touched")
    .limit(1)
    .maybeSingle();
  if (q.error) throw new CJError("Cannot check jobs.");
  if (!q.data) return;
  const claim = await client
    .from("cj_import_jobs")
    .update({ lease, locked_until: new Date(start + 115000).toISOString() })
    .eq("id", q.data.id)
    .eq("status", "queued")
    .lt("locked_until", new Date().toISOString())
    .select("*")
    .maybeSingle();
  if (claim.error) throw new CJError("Cannot claim import.");
  if (!claim.data) return;
  const j: Job = claim.data;
  async function checkpoint(values: object) {
    const r = await client
      .from("cj_import_jobs")
      .update({ ...values, touched: new Date().toISOString() })
      .eq("id", j.id)
      .eq("status", "queued")
      .eq("lease", lease)
      .select("id")
      .maybeSingle();
    if (r.error) throw new CJError("Import interrupted.");
    return !!r.data;
  }
  try {
    for (let i = 0; i < 12 && Date.now() - start < 36000; i++) {
      if (!j.remaining.length) {
        if (j.last_page) {
          await checkpoint({
            status: "done",
            lease: null,
            locked_until: new Date(0).toISOString(),
          });
          return;
        }
        if (j.page >= 1000 && !j.brand_id) {
          await checkpoint({
            status: "paused",
            note: "CJ page limit reached. Review the imported listings.",
            lease: null,
            locked_until: new Date(0).toISOString(),
          });
          return;
        }
        const next = await list(j, j.origin, j.page + 1);
        Object.assign(j, next, { page: j.page + 1 });
        if (!(await checkpoint({ ...next, page: j.page }))) return;
        if (!j.remaining.length) continue;
      }
      const pid = j.remaining[0]!;
      const dup = await client
        .from("cj_products")
        .select("id")
        .eq("pid", pid)
        .eq("origin", j.origin)
        .maybeSingle();
      if (dup.error) throw new CJError("Inventory temporarily unavailable.");
      let note: string | undefined;
      try {
        if (
          dup.data ||
          !(await importCJ(pid, j.origin, j.markup_cents, j, j.store_category))
        )
          j.existing++;
        else j.added++;
      } catch (e) {
        if (!(e instanceof SkipCJ)) throw e;
        j.skipped++;
        note = pid + " · " + e.message;
      }
      j.remaining.shift();
      j.attempts = 0;
      if (
        !(await checkpoint({
          remaining: j.remaining,
          skipped: j.skipped,
          existing: j.existing,
          added: j.added,
          attempts: 0,
          ...(note ? { note } : {}),
        }))
      )
        return;
    }
  } catch (e) {
    const paused = j.attempts >= 2;
    await checkpoint({
      attempts: j.attempts + 1,
      status: paused ? "paused" : "queued",
      note:
        (e instanceof CJError ? e.message : "CJ temporarily unavailable.") +
        (paused ? " Review and resume." : " Will retry."),
      lease: null,
      locked_until: new Date(0).toISOString(),
    });
  } finally {
    await checkpoint({ lease: null, locked_until: new Date(0).toISOString() });
  }
}
