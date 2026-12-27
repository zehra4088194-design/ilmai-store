import "server-only";
import { z } from "zod";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { CJError, type Listing } from "@/lib/cj";
import { cj } from "./CJClient";
import { coverUrl } from "./CJCatalog";
import type { Offer } from "@/lib/cj-order";
const cache = new Map<string, { until: number; ok: boolean }>();
export async function reachable(
  sku: string,
  origin: string,
  destination: string,
  fresh = false,
) {
  const key = JSON.stringify([sku, origin, destination]);
  const known = cache.get(key);
  if (!fresh && known && known.until > Date.now()) return known.ok;
  const raw = await cj("logistic/getAvailableLogistics", undefined, {
    sku,
    startCountryCode: origin,
    destCountryCode: destination,
  });
  const ok =
    z.array(z.object({ logisticsName: z.string().trim().min(1) })).parse(raw)
      .length > 0;
  if (cache.size >= 10000) cache.delete(cache.keys().next().value!);
  cache.set(key, { ok, until: Date.now() + 15 * 60000 });
  return ok;
}
// A customer receives only listings/options with a verified delivery route. No
// draft names, wholesale prices, warehouse counts or unrelated options in JSON.
export async function browse(
  destination: string,
  offset: number,
  index: number,
  item?: string,
) {
  const client = db();
  const settings = await client
    .from("cj_settings")
    .select("auto_hide")
    .single();
  if (settings.error)
    throw new CJError("International catalog is unavailable.");
  let q = client
    .from("cj_products")
    .select("*,categories(name,is_active)")
    .eq("published", true);
  if (settings.data.auto_hide) q = q.eq("stock_out", false);
  if (item) q = q.eq("id", item);
  const result = await q
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + 12);
  if (result.error)
    throw new CJError("Could not load the international catalog.");
  const items: Offer[] = [];
  let called = 0;
  for (const [i, value] of result.data.entries()) {
    if (i === 12) return { items, next: { offset: offset + i, index: 0 } };
    const p = value as Listing & {
      categories: null | { is_active: boolean; name: string };
    };
    if (p.categories && !p.categories.is_active) continue;
    const variants: Offer["options"] = [];
    let cursor = i === 0 ? index : 0;
    for (let j = i === 0 ? index : 0; j < p.variants.length; j++) {
      const v = p.variants[j]!;
      if (
        v.sku.length > 100 ||
        v.stock === null ||
        (!v.stock && (!p.stock_out || settings.data.auto_hide))
      )
        continue;
      if (called >= 6) break;
      cursor = j + 1;
      called++;
      if (await reachable(v.sku, p.origin, destination))
        variants.push({
          vid: v.vid,
          name: v.name,
          image: v.image,
          price: v.cost + p.markup_cents,
          limit: Math.min(10, v.stock ?? 0),
        });
    }
    if (variants.length) {
      const blocked = new Set(
        p.variants
          .filter((v) => !variants.some((x) => x.vid === v.vid))
          .map((v) => v.image)
          .filter(Boolean),
      );
      for (const option of variants) blocked.delete(option.image);
      const images = p.images.filter((url) => !blocked.has(url)),
        cover = await coverUrl(p);
      items.push({
        id: p.id,
        title: p.title,
        description: p.description,
        category: p.categories?.name || p.category || "General",
        brand: p.brand || "",
        preview: blocked.has(cover) ? images[0] || variants[0]!.image : cover,
        images,
        options: variants,
      });
    }
    if (called >= 6) {
      // Return a resume cursor even if the page contained unsupported products.
      return {
        items,
        next:
          cursor < p.variants.length
            ? { offset: offset + i, index: cursor }
            : i + 1 < result.data.length
              ? { offset: offset + i + 1, index: 0 }
              : null,
      };
    }
  }
  return { items, next: null };
}
