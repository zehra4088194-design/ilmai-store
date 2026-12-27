import "server-only";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import {
  catalog,
  detail,
  inventory,
  updateStock,
  CJError,
  type Listing,
} from "@/lib/cj";
import { companyOf, verifyGroup, SkipCJ, type Group } from "@/lib/cj-company";
import { cj } from "./CJClient";
import { StorageService } from "./StorageService";

export async function searchCJ(keyword: string, page: number, origin: string) {
  return catalog(
    await cj("product/listV2", {
      keyWord: keyword,
      page: String(page),
      size: "20",
      countryCode: origin,
    }),
  );
}
async function counts(pid: string, origin: string) {
  return inventory(
    await cj("product/stock/getInventoryByPid", { pid }),
    origin,
  );
}
export async function liveItem(pid: string, origin: string) {
  const info = await cj("product/query", { pid });
  return detail(info, pid, await counts(pid, origin));
}
export async function importCJ(
  pid: string,
  origin: string,
  markup: number,
  group?: Group,
  storeCategory?: string | null,
) {
  const raw = await cj("product/query", { pid });
  let meta: ReturnType<typeof verifyGroup> | undefined;
  if (group) meta = verifyGroup(raw, pid, group);
  else
    try {
      meta = companyOf(raw, pid);
    } catch {
      /* Not all CJ products have public supplier IDs. */
    }
  const stock = await counts(pid, origin);
  let info: ReturnType<typeof detail>;
  try {
    info = detail(raw, pid, stock);
  } catch {
    throw new SkipCJ("No complete, approved listing for this product.");
  }
  if (!info.variants.some((v) => v.stock != null))
    throw new SkipCJ(
      "No stock information for this origin. Try another warehouse country.",
    );
  const { error, data } = await db()
    .from("cj_products")
    .insert({
      ...info,
      ...meta,
      store_category: storeCategory ?? null,
      pid,
      origin,
      markup_cents: markup,
      stock_out: info.variants.every((v) => v.stock === 0),
    })
    .select("id")
    .single();
  if (group && error?.code === "23505") return null;
  if (error || !data)
    throw new CJError(
      error?.code === "23505"
        ? "Already imported from this origin."
        : "Import failed. Check the CJ migration.",
    );
  return data.id as string;
}
export async function listing(id: string, publicOnly = true): Promise<Listing> {
  let q = db()
    .from("cj_products")
    .select("*,categories(is_active)")
    .eq("id", id);
  if (publicOnly) q = q.eq("published", true).eq("stock_out", false);
  const { data, error } = await q.single();
  if (
    error ||
    !data ||
    (publicOnly && data.categories && !data.categories.is_active)
  )
    throw new CJError("CJ product unavailable.");
  return data;
}
export async function editListing(
  id: string,
  fields: {
    published: boolean;
    title: string;
    description: string;
    markup_cents: number;
  },
) {
  const p = await listing(id, false);
  if (fields.published && !(p.cover || p.images.length))
    throw new CJError("Upload a cover before publishing.");
  if (
    fields.published &&
    p.stock_out === false &&
    !p.variants.some((v) => v.stock)
  )
    throw new CJError("Verify stock before publishing.");
  const { error } = await db()
    .from("cj_products")
    .update(fields)
    .eq("id", id)
    .select("id")
    .single();
  if (error) throw new CJError("Could not save product.");
}
export async function setCover(id: string, file: File | null, index?: number) {
  const p = await listing(id, false);
  let cover: string | undefined;
  if (file) {
    if (!file.size || file.size > 4194304)
      throw new CJError("Use a JPEG or PNG under 4 MB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const type =
      bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        ? "png"
        : bytes.subarray(0, 3).toString("hex") === "ffd8ff"
          ? "jpeg"
          : null;
    if (!type) throw new CJError("Use JPEG or PNG.");
    cover = (
      await StorageService.uploadProductMedia(
        "cj/" + crypto.randomUUID() + "." + type,
        bytes,
        "image/" + type,
      )
    ).key;
  } else if (index !== undefined) cover = p.images[index];
  if (!cover) throw new CJError("Choose a photo from this listing.");
  let q = db().from("cj_products").update({ cover }).eq("id", id);
  q = p.cover ? q.eq("cover", p.cover) : q.is("cover", null);
  const { error } = await q.select("id").single();
  if (error) throw new CJError("Refresh to verify your latest cover.");
}
export async function coverUrl(p: Listing) {
  return !p.cover
    ? (p.images[0] ?? "")
    : p.images.includes(p.cover)
      ? p.cover
      : StorageService.getProductMediaUrl(p.cover);
}
export async function stockCJ(manual = false) {
  const client = db(),
    lease = crypto.randomUUID(),
    start = Date.now();
  let claim = client
    .from("cj_settings")
    .update({ lease, locked_until: new Date(start + 150000).toISOString() })
    .eq("id", true)
    .lt("locked_until", new Date().toISOString());
  if (!manual) claim = claim.eq("auto_sync", true);
  const { data: lock, error } = await claim.select("id").maybeSingle();
  if (error) throw new CJError("Check CJ stock settings.");
  if (!lock) return { message: "Sync paused or already running." };
  const report = { updated: 0, failed: 0, unknown: 0, soldOut: 0, more: false };
  try {
    let q = client
      .from("cj_products")
      .select("id,pid,origin,variants,stock_out,checked_at")
      .order("last_attempt")
      .order("id")
      .limit(51);
    if (!manual) q = q.eq("published", true);
    const { data, error } = await q;
    if (error) throw new CJError("Cannot read CJ stock.");
    for (const p of data) {
      if (
        Date.now() - start > 75000 ||
        report.failed >= 3 ||
        report.updated + report.failed >= 50
      ) {
        report.more = true;
        break;
      }
      const now = new Date().toISOString();
      try {
        const next = updateStock(
          p.variants,
          await counts(p.pid, p.origin),
          p.stock_out,
        );
        const save = await client
          .from("cj_products")
          .update({
            variants: next.variants,
            stock_out: next.stock_out,
            checked_at: now,
            last_attempt: now,
          })
          .eq("id", p.id)
          .eq("checked_at", p.checked_at)
          .select("id")
          .single();
        if (save.error) throw new Error();
        report.updated++;
        report.unknown += next.unknown;
        if (next.stock_out) report.soldOut++;
      } catch {
        report.failed++;
        await client
          .from("cj_products")
          .update({ last_attempt: now })
          .eq("id", p.id)
          .eq("checked_at", p.checked_at);
      }
    }
  } finally {
    const done = await client
      .from("cj_settings")
      .update({
        report,
        last_run: new Date().toISOString(),
        lease: null,
        locked_until: new Date(0).toISOString(),
      })
      .eq("lease", lease)
      .select("id")
      .single();
    if (done.error) throw new CJError("Unable to save sync report.");
  }
  return report;
}
