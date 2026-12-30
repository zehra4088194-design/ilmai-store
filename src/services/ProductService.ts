import "server-only";
import { family } from "@/lib/collections";
import { saveCategoryLinks } from "./product-category-links";
import { CategoryService } from "./CategoryService";
import { productGallery } from "@/lib/product-gallery";
import {expired} from "@/lib/seller-plan";
import { adTargetingMetadata } from "@/lib/ad-filters";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { AppError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { StorageService } from "./StorageService";
import { ProductMediaService } from "./ProductMediaService";
import { PHYSICAL_GOODS_ENABLED, PHYSICAL_PRODUCT_TYPES } from "@/constants/product";
import { siteConfig } from "@/config/site";
import type { Product } from "@/types/domain";
import type { z } from "zod";
import type { productListQuerySchema, adminCreateProductSchema, adminUpdateProductSchema } from "@/validators/product";

// Supabase responses are intentionally ungenerated in this scaffold; this
// boundary is the single mapping point from database rows to domain types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = Record<string, any>;
const select = "*, product_variants(*, inventory_items(quantity_available, low_stock_threshold)), product_media(*), product_categories(category:categories(*))";
// The INNER join limits both rows and exact counts to the selected category family.
const publicSelect = "*, product_variants(*), product_media(*), product_categories(category:categories(*))";
const selectFilteredByCategory = "*, product_variants(*), product_media(*), product_categories!inner(category:categories!inner(*))";

// Exported so PromotionService.getFeaturedProducts can map raw product rows
// the same way instead of skipping the media-URL step entirely.
export async function mapProduct(row: Raw): Promise<Product> {
  const mediaRows = (row.product_media ?? []).filter((m: Raw) => m.media_type !== "digital_file");
  const uploads = await Promise.all(mediaRows.map(async (m: Raw) => ({
    id: m.id,
    url: await StorageService.getProductMediaUrl(m.storage_key),
    mediaType: m.media_type,
    altText: m.alt_text ?? undefined,
    isPrimary: m.is_primary,
    sortOrder: m.sort_order,
  })));
  const supplier=row.metadata?.fulfillment_mode;
  const media = productGallery(uploads, supplier, row.metadata?.[supplier]?.images, row.metadata?.cover_media_id, row.title);
  return {
    id: row.id, slug: row.slug, title: row.title, description: row.description ?? undefined,
    fulfillmentMode: supplier==="apna" ? "apna" : supplier==="markaz" ? "markaz" : row.metadata?.fulfillment_mode==="hhc" ? "hhc" : row.metadata?.fulfillment_mode === "local" ? "local" : "third_party",
    productType: row.product_type, status: row.status,
    basePrice: { amountMinor: row.base_price_minor, currency: row.currency },
    compareAtPrice: row.compare_at_price_minor != null ? { amountMinor: row.compare_at_price_minor, currency: row.currency } : undefined,
    deliveryFee: { amountMinor: row.delivery_fee_minor ?? 0, currency: row.currency },
    isFeatured: row.is_featured,
    variants: (row.product_variants ?? []).map((v: Raw) => {
      // inventory_items.variant_id is UNIQUE, so PostgREST embeds it as a single object, not an
      // array (an array embed only happens for a to-many relation) — reading v.inventory_items[0]
      // here always came back undefined and silently forced every physical product's stock to 0,
      // showing "Out of Stock" no matter what was actually in the database. A digital variant has
      // no row there at all, hence the `Array.isArray` guard so a defensive `[0]` read (in case a
      // future migration ever changes this to a to-many relation) doesn't crash on a plain object.
      const inventory = Array.isArray(v.inventory_items) ? v.inventory_items[0] : v.inventory_items;
      const stockQuantity = v.requires_shipping ? (inventory?.quantity_available ?? 0) : undefined;
      const lowStockThreshold = v.requires_shipping ? (inventory?.low_stock_threshold ?? 5) : undefined;
      return { id: v.id, productId: v.product_id, sku: v.sku, name: v.name, price: { amountMinor: v.price_minor, currency: v.currency }, isDefault: v.is_default, requiresShipping: v.requires_shipping, weightGrams: v.weight_grams ?? undefined, stockQuantity, lowStockThreshold, inStock: v.requires_shipping ? stockQuantity! > 0 : undefined, providerPriceId: typeof v.metadata?.provider_price_id === "string" ? v.metadata.provider_price_id : undefined };
    }),
    categories: (row.product_categories ?? []).map((x: Raw) => x.category).filter(Boolean).map((c: Raw) => ({ id: c.id, slug: c.slug, name: c.name, description: c.description ?? undefined, parentId: c.parent_id ?? undefined })),
    // Digital files are private entitlements, never public product media.
    media,
    sellerId: row.seller_id ?? undefined,
    adCollectionId: row.metadata?.ad_collection_id ?? undefined,
    adTargeting:
      row.metadata?.ad_filters || row.metadata?.ad_audience || row.metadata?.ad_category || row.metadata?.ad_grade_level
        ? {
            filters: row.metadata?.ad_filters ?? undefined,
            audience: row.metadata?.ad_audience || undefined,
            category: row.metadata?.ad_category || undefined,
            gradeLevel: row.metadata?.ad_grade_level || undefined,
          }
        : undefined,
    downloadLink: row.download_link ?? undefined,
  };
}



// Zips the just-inserted variant rows (id, requires_shipping — in the same
// order they were sent, since it's a single bulk insert) back against the
// source variants that carried the requested stock, then builds the
// inventory_items rows for the shippable ones only.
// A product with existing orders can't be hard-deleted — order_items.
// product_id deliberately has no ON DELETE CASCADE (losing the product
// link on past orders would corrupt order history), so Postgres raises a
// foreign-key-violation (23503) instead. Surface that as a clear,
// actionable message rather than the generic 500 an unhandled Error would
// produce.
function productDeleteError(error: { message: string; code?: string }) {
  if (error.code === "23503") {
    return new ConflictError('This product has past orders and can’t be deleted. Set its status to "archived" instead — it disappears from the store but keeps order history intact.');
  }
  return new AppError(error.message, 500);
}

// products.slug and product_variants.sku are both globally unique (across
// every seller, not just per-product) — reusing either from an earlier
// listing raises a 23505 unique-violation on insert/update. Surface *which*
// field collided in plain language instead of the raw Postgres constraint
// name, since silently reusing a slug/SKU is the single most common way a
// second product create/edit fails right after a first one worked fine.
function productWriteError(error: { message: string; code?: string }) {
  if (error.code === "23505") {
    if (error.message.includes("products_slug_key")) return new ConflictError("That slug (page link) is already used by another product — pick a different one.");
    if (error.message.includes("product_variants_sku_key")) return new ConflictError("That SKU is already used by another product's variant — SKUs must be unique across your whole catalog, not just this product. Pick a different one.");
    return new ConflictError("That value is already used by another product.");
  }
  return new ValidationError(error.message);
}

// Marks the media row created from syncNotesProduct's auto-generated cover so a later re-sync
// (price/theme change on the same resource) replaces it instead of piling up a new image on top
// of the old one every time. Any other media on the product (e.g. an admin manually added
// photos) is left alone except for having is_primary cleared, so the fresh cover is the one shown.
const AUTO_COVER_ALT_TEXT = "notes-auto-cover";

async function replaceAutoCover(db: ReturnType<typeof createSupabaseAdminClient>, productId: string, coverSvg: string): Promise<void> {
  const { data: stale } = await db.from("product_media").select("id").eq("product_id", productId).eq("alt_text", AUTO_COVER_ALT_TEXT);
  for (const row of stale ?? []) await ProductMediaService.adminDelete(productId, row.id);
  await db.from("product_media").update({ is_primary: false }).eq("product_id", productId);
  await ProductMediaService.adminUpload(productId, {
    name: "cover.svg",
    type: "image/svg+xml",
    bytes: Buffer.from(coverSvg, "utf-8"),
    mediaType: "image",
    altText: AUTO_COVER_ALT_TEXT,
    isPrimary: true,
  });
}

function stockRowsFor(inserted: Raw[] | null, source: { requiresShipping: boolean; stockQuantity?: number; lowStockThreshold?: number }[]): Raw[] {
  return (inserted ?? [])
    .map((v: Raw, i: number) => ({ id: v.id, requiresShipping: v.requires_shipping, stockQuantity: source[i]?.stockQuantity, lowStockThreshold: source[i]?.lowStockThreshold }))
    .filter((v) => v.requiresShipping)
    .map((v) => ({ variant_id: v.id, quantity_available: v.stockQuantity ?? 0, ...(v.lowStockThreshold !== undefined ? { low_stock_threshold: v.lowStockThreshold } : {}) }));
}

type VariantWrite = { sku: string; name: string; priceMinor: number; currency: string; isDefault: boolean; requiresShipping: boolean; stockQuantity?: number; lowStockThreshold?: number; weightGrams?: number; providerPriceId?: string };

// `sellerUpdate`/`adminUpdate` used to delete every variant row and
// re-insert the whole set on any save — but `cart_items.variant_id` is
// `NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE`, so that
// wiped a customer's cart line for this product on an unrelated field
// edit. SKU is globally unique and is the only stable identifier the
// product form actually sends per variant, so use it to diff: a variant
// whose SKU still appears gets updated in place (same row id, cart lines
// intact); only a variant whose SKU was actually removed gets deleted.
async function syncVariants(db: ReturnType<typeof createSupabaseAdminClient>, productId: string, variants: VariantWrite[]): Promise<void> {
  const { data: existing, error: existingError } = await db.from("product_variants").select("id, sku").eq("product_id", productId);
  if (existingError) throw productWriteError(existingError);
  const existingBySku = new Map((existing ?? []).map((v: Raw) => [v.sku as string, v.id as string]));
  const incomingSkus = new Set(variants.map((v) => v.sku));

  const toDeleteIds = (existing ?? []).filter((v: Raw) => !incomingSkus.has(v.sku)).map((v: Raw) => v.id);
  if (toDeleteIds.length) { const { error } = await db.from("product_variants").delete().in("id", toDeleteIds); if (error) throw productWriteError(error); }

  for (const v of variants) {
    const existingId = existingBySku.get(v.sku);
    if (!existingId) continue;
    const { error } = await db.from("product_variants").update({ name: v.name, price_minor: v.priceMinor, currency: v.currency, is_default: v.isDefault, requires_shipping: v.requiresShipping, weight_grams: v.weightGrams ?? null, ...(v.providerPriceId ? { metadata: { provider_price_id: v.providerPriceId } } : {}) }).eq("id", existingId);
    if (error) throw productWriteError(error);
    if (v.requiresShipping) {
      const stockUpdate: Raw = { variant_id: existingId, quantity_available: v.stockQuantity ?? 0 };
      if (v.lowStockThreshold !== undefined) stockUpdate.low_stock_threshold = v.lowStockThreshold;
      const { error: stockError } = await db.from("inventory_items").upsert(stockUpdate, { onConflict: "variant_id" });
      if (stockError) throw new ValidationError(stockError.message);
    }
  }

  const toInsert = variants.filter((v) => !existingBySku.has(v.sku));
  if (toInsert.length) {
    const { data: inserted, error: insertError } = await db.from("product_variants").insert(toInsert.map((v) => ({ product_id: productId, sku: v.sku, name: v.name, price_minor: v.priceMinor, currency: v.currency, is_default: v.isDefault, requires_shipping: v.requiresShipping, weight_grams: v.weightGrams, metadata: v.providerPriceId ? { provider_price_id: v.providerPriceId } : {} }))).select("id,requires_shipping");
    if (insertError) throw productWriteError(insertError);
    const stockRows = stockRowsFor(inserted, toInsert);
    if (stockRows.length) { const { error: stockError } = await db.from("inventory_items").insert(stockRows); if (stockError) throw new ValidationError(stockError.message); }
  }
}

// Preserve the caller's RLS product query. Only look up availability for
// variants already returned, without loading counts or thresholds.
export async function publicProducts(rows:Raw[]):Promise<Product[]>{
  const products=await Promise.all(rows.map(mapProduct));
  const variants=products.flatMap(p=>p.variants);
  const ids=variants.filter(v=>v.requiresShipping).map(v=>v.id);
  const available=new Set<string>();
  for(let start=0;start<ids.length;start+=100){
    const result=await createSupabaseAdminClient().from("inventory_items").select("variant_id")
      .in("variant_id",ids.slice(start,start+100)).gt("quantity_available",0);
    if(result.error)throw new Error("Unable to load availability.");
    for(const row of result.data)available.add(row.variant_id);
  }
  for(const variant of variants){
    delete variant.stockQuantity;
    delete variant.lowStockThreshold;
    if(variant.requiresShipping)variant.inStock=available.has(variant.id);
  }
  return products;
}

export const ProductService = {
  async adminSetCover(id: string, mediaId: string) {
    const db = createSupabaseAdminClient();
    const { data, error } = await db.from("products").select(select).eq("id",id).single();
    if (error || !data) throw new NotFoundError("Product not found.");
    const product = await mapProduct(data);
    if (!product.media.some(m => m.id === mediaId && m.mediaType === "image"))
      throw new ValidationError("Choose a photo from this product.");
    const result = await db.from("products")
      .update({ metadata: { ...data.metadata, cover_media_id: mediaId } })
      .eq("id", id).eq("updated_at", data.updated_at).select("id").single();
    if (result.error) throw new ValidationError("Product changed. Refresh and select the cover again.");
  },

  async adminList(): Promise<Product[]> {
    const { data, error } = await createSupabaseAdminClient().from("products").select(select).order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return Promise.all((data ?? []).map(mapProduct));
  },
  async list(query: z.infer<typeof productListQuerySchema>): Promise<{ items: Product[]; total: number }> {
    const db = await createSupabaseServerClient();
    let request = db.from("products").select(query.categorySlug ? selectFilteredByCategory : publicSelect, { count: "exact" }).eq("status", "published").is("metadata->>supplier_hidden", null)
      // syncNotesProduct's "notes-<resourceId>" products stay published (so the one student who
      // ordered it can still open its direct link, pick a theme, and check out normally) but are
      // never meant to be a browsable storefront listing — this is the one place that excludes
      // them from general browsing/search, which is also what keeps them out of the
      // store_products ad feed (it reads this same list via /api/products).
      .not("slug", "like", "notes-%");
    if (!PHYSICAL_GOODS_ENABLED) request = request.not("product_type", "in", `(${PHYSICAL_PRODUCT_TYPES.join(",")})`);
    // Apps live in their own "Softwares" section (/store?type=app) and are
    // deliberately hidden from the general storefront listing/search so they
    // don't mix with study products on the main shelf.
    if (!query.productType) request = request.neq("product_type", "app");
    if (query.search) {
      // search_product_ids (see migration fuzzy_product_search) does a
      // substring match OR a pg_trgm similarity match, so a typo like
      // "chemestry" still surfaces "Chemistry" results instead of nothing.
      // The RPC call itself can't suffer the old PostgREST .or()-string
      // injection problem (the term is a bound function argument, not
      // interpolated filter syntax) — but a malformed/oversized term could
      // still error, so this still degrades to "no results" rather than a
      // crash either way.
      const { data: matches, error: searchError } = await db.rpc("search_product_ids", { search_term: query.search });
      if (searchError) return { items: [], total: 0 };
      const ids = (matches ?? []).map((row: { id: string }) => row.id);
      if (!ids.length) return { items: [], total: 0 };
      request = request.in("id", ids);
    }
    if (query.categorySlug) {
      const categories = await CategoryService.list();
      const selected = categories.find(c => c.slug === query.categorySlug);
      if (!selected) return { items: [], total: 0 };
      request = request.in("product_categories.category_id", [...family(categories, selected.id)]);
    }
    if (query.productType) request = request.eq("product_type", query.productType);
    if (query.minPriceMinor !== undefined) request = request.gte("base_price_minor", query.minPriceMinor);
    if (query.maxPriceMinor !== undefined) request = request.lte("base_price_minor", query.maxPriceMinor);
    request = query.sort === "price_asc" ? request.order("base_price_minor") : query.sort === "price_desc" ? request.order("base_price_minor", { ascending: false }) : request.order("created_at", { ascending: false });
    const from = (query.page - 1) * query.pageSize;
    const { data, error, count } = await request.order("id").range(from, from + query.pageSize - 1);
    if (error) {
      // A malformed filter (or any other query-shape error tied to
      // user-controlled input like search) should degrade to "no results"
      // rather than take down the whole /store page.
      if (query.search) return { items: [], total: 0 };
      throw new Error(error.message);
    }
    const items = await publicProducts(data ?? []);
    return { items, total: count ?? items.length };
  },

  /** Minimal published-product listing for sitemap.ts — slug + last-updated only, no joins. */
  async listPublishedForSitemap(): Promise<Array<{ slug: string; updatedAt: string }>> {
    let request = (await createSupabaseServerClient())
      .from("products")
      .select("slug, updated_at")
      .eq("status", "published").is("metadata->>supplier_hidden", null)
      // Unlisted (see list()'s comment) — no reason to publish these one-off links in the sitemap.
      .not("slug", "like", "notes-%");
    if (!PHYSICAL_GOODS_ENABLED) request = request.not("product_type", "in", `(${PHYSICAL_PRODUCT_TYPES.join(",")})`);
    const { data, error } = await request.order("updated_at", { ascending: false }).limit(5000);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row: Raw) => ({ slug: row.slug as string, updatedAt: row.updated_at as string }));
  },

  async getBySlug(slug: string): Promise<Product> {
    const { data, error } = await (await createSupabaseServerClient()).from("products").select(publicSelect).eq("slug", slug).eq("status", "published").is("metadata->>supplier_hidden", null).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new NotFoundError("Product not found.");
    if (!PHYSICAL_GOODS_ENABLED && PHYSICAL_PRODUCT_TYPES.includes(data.product_type)) throw new NotFoundError("Product not found.");
    return (await publicProducts([data]))[0]!;
  },

  async adminGetById(id: string): Promise<Product> {
    const { data, error } = await createSupabaseAdminClient().from("products").select(select).eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new NotFoundError("Product not found.");
    return mapProduct(data);
  },

  async adminCreate(input: z.infer<typeof adminCreateProductSchema>, hhc?:import("@/lib/hhc").ImportInfo, markaz?:import("@/lib/markaz").MarkazInfo, apna?:import("@/lib/apna").ApnaInfo): Promise<Product> {
    const db = createSupabaseAdminClient();
    if (input.adCollectionId && !input.categoryIds.includes(input.adCollectionId)) throw new ValidationError("Select a product category for the ad.");
    const { data, error } = await db.from("products").insert({ slug: input.slug, title: input.title, description: input.description, product_type: input.productType, status: input.status, base_price_minor: input.basePriceMinor, currency: input.currency, compare_at_price_minor: input.compareAtPriceMinor ?? null, delivery_fee_minor: input.deliveryFeeMinor ?? 0, is_featured: input.isFeatured, download_link: input.downloadLink, metadata: {...adTargetingMetadata(input), ad_collection_id: input.adCollectionId ?? null, ...(apna ? {fulfillment_mode:"apna",apna} : markaz ? {fulfillment_mode:"markaz",markaz} : hhc ? {fulfillment_mode:"hhc",hhc} : {fulfillment_mode: input.fulfillmentMode ?? "third_party"})} }).select("id").single();
    if (error) throw productWriteError(error);
    if (!data) throw new ValidationError("Product could not be created.");
    const { data: variants, error: variantsError } = await db.from("product_variants").insert(input.variants.map((v) => ({ product_id: data.id, sku: v.sku, name: v.name, price_minor: v.priceMinor, currency: v.currency, is_default: v.isDefault, requires_shipping: v.requiresShipping, weight_grams: v.weightGrams, metadata: v.providerPriceId ? { provider_price_id: v.providerPriceId } : {} }))).select("id,requires_shipping");
    if (variantsError) {
      if(hhc||markaz||apna) await db.from("products").delete().eq("id",data.id).eq("status","draft");
      throw productWriteError(variantsError);
    }
    const stockRows = stockRowsFor(variants, input.variants);
    if (stockRows.length) { const { error: stockError } = await db.from("inventory_items").insert(stockRows); if (stockError) {
      if(hhc||markaz||apna) await db.from("products").delete().eq("id",data.id).eq("status","draft");
      throw new ValidationError(stockError.message);
    } }
    await saveCategoryLinks(db, data.id, input.categoryIds);
    const { data: full, error: readError } = await db.from("products").select(select).eq("id", data.id).single();
    if (readError || !full) throw new AppError(readError?.message ?? "Product could not be loaded.", 500);
    return mapProduct(full);
  },

  async adminUpdate(input: z.infer<typeof adminUpdateProductSchema>): Promise<Product> {
    const db = createSupabaseAdminClient();
    const { id, variants, categoryIds, adCollectionId, adFilters, adAudience, adCategory, adGradeLevel, fulfillmentMode, ...fields } = input;
    const previous = await db.from("products").select("metadata,updated_at,seller_id,product_categories(category_id)").eq("id",id).single();
    if (previous.error || !previous.data) throw new NotFoundError("Product not found.");

    const assigned = categoryIds ?? previous.data.product_categories.map((link: { category_id: string }) => link.category_id);
    if (adCollectionId && !assigned.includes(adCollectionId)) throw new ValidationError("Select a product category for the ad.");
    const selected = adCollectionId === undefined ? previous.data.metadata?.ad_collection_id : adCollectionId;
    if(previous.data.metadata?.fulfillment_mode==="markaz"){
      const source=previous.data.metadata.markaz;
      if(!source || previous.data.seller_id || (fields.productType && fields.productType!=="physical") ||
        (fields.currency && fields.currency!=="PKR") || (fields.slug && fields.slug!=="markaz-"+source.id) ||
        variants?.some(v=>!source.skus.includes(v.sku)||!v.requiresShipping||v.currency!=="PKR"))
        throw new ValidationError("Keep the original Markaz slug and SKUs, physical shipping and PKR.");
    }
    if(previous.data.metadata?.fulfillment_mode==="apna"){
      const source=previous.data.metadata.apna;
      if(!source?.skus || previous.data.seller_id || (fields.productType && fields.productType!=="physical") ||
        (fields.currency && fields.currency!=="PKR") || (fields.slug && fields.slug!=="apna-"+source.id) ||
        variants?.some(v=>!Object.hasOwn(source.skus,v.sku)||!v.requiresShipping||v.currency!=="PKR"))
        throw new ValidationError("Keep the original ApnaDropship slug and SKUs, physical shipping and PKR.");
    }
    if (previous.data.metadata?.fulfillment_mode==="hhc") {
      const source=previous.data.metadata.hhc;
      if (previous.data.seller_id || !source || (fields.productType && fields.productType!=="physical") ||
          (fields.currency && fields.currency!=="PKR") || (fields.slug && fields.slug!=="hhc-"+source.id) ||
          variants?.some(v=>!Object.hasOwn(source.skus,v.sku) || !v.requiresShipping || v.currency!=="PKR"))
        throw new ValidationError("Keep the original HHC slug and SKUs, physical shipping and PKR.");
    }
    if (previous.data.seller_id && fields.status === "published") {
      const owner = await db.from("sellers").select("id,seller_expires_at").eq("id",previous.data.seller_id).eq("status","active").maybeSingle();
      if (owner.error || !owner.data || expired(owner.data.seller_expires_at)) throw new ValidationError("Approve this seller before publishing.");
    }
    const update: Raw = { metadata: { ...previous.data.metadata, ad_collection_id: categoryIds && !categoryIds.includes(selected) ? null : selected, ...adTargetingMetadata({ adFilters, adAudience, adCategory, adGradeLevel }), ...(previous.data.seller_id ? {fulfillment_mode:"seller"} : ["hhc","markaz","apna"].includes(previous.data.metadata?.fulfillment_mode) ? {} : fulfillmentMode ? { fulfillment_mode: fulfillmentMode } : {}) } };
    for (const [key, value] of Object.entries(fields)) if (value !== undefined) update[key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)] = value;
    const { data: changed, error } = await db.from("products").update(update).eq("id", id).eq("updated_at",previous.data.updated_at).select("id").single();
    if (!changed && !error) throw new ValidationError("Product changed. Reload and try again.");
    if (error) throw productWriteError(error);
    if (variants) await syncVariants(db, id, variants);
    if (categoryIds) await saveCategoryLinks(db, id, categoryIds, previous.data.product_categories);
    const { data, error: readError } = await db.from("products").select(select).eq("id", id).single();
    if (readError || !data) throw new NotFoundError("Product not found.");
    return mapProduct(data);
  },

  // Called from POST /api/internal/notes-product (a bearer-secret service-to-service route —
  // see that route's comment) when a student on ilmai.study taps "Order printed notes" on a
  // library resource. Idempotent by design: the slug is deterministic from resourceId
  // (`notes-<resourceId>`), so a repeat call for the same resource updates the existing
  // product's price/title in place instead of creating a duplicate — the price can legitimately
  // change if ilmai.study's per-page rate or the resource's cached page count changes.
  //
  // Deliberately unlisted, not a real storefront listing: stays product_categories "Books" and
  // status "published" (so the direct link this call's caller gets back still works end to end —
  // theme picker, add to cart, buy — with zero special-casing anywhere else in checkout/orders),
  // but ProductService.list/listPublishedForSitemap both exclude every "notes-*" slug from
  // browsing, search, the sitemap, and — since the store_products ad feed reads that same public
  // list — from ads too. Nobody finds this by browsing the store; only the one student who
  // ordered it ever gets the link. A hard delete isn't an option once it's been ordered anyway
  // (products.id is referenced by order_items with no ON DELETE CASCADE — see productDeleteError).
  //
  // Always product_type "book" (not "notes") — this store's own UI (product-detail.tsx) treats
  // product_type "notes" as a digital/instant-access item, but these are physical printed
  // copies priced by page count and shipped, so "book" (already in PHYSICAL_PRODUCT_TYPES) is
  // what actually gets the correct "delivery within Pakistan" checkout treatment.
  async syncNotesProduct(input: {
    resourceId: string;
    title: string;
    priceMinor: number;
    pageCount: number;
    // Which PDF theme version(s) the resource actually has — one variant each when both exist,
    // so the student picks light/dark right on the product page like any other variant choice;
    // just one variant when only one theme exists (nothing to choose).
    hasLightVersion: boolean;
    hasDarkVersion: boolean;
    // Auto-generated cover (ilmai.study's studyCoverSvg.ts) — raw SVG markup, stored as this
    // product's primary image in place of the generic placeholder icon. See replaceAutoCover.
    coverSvg: string;
  }): Promise<{ id: string; slug: string; url: string }> {
    const slug = `notes-${input.resourceId}`;
    const db = createSupabaseAdminClient();
    const [{ data: existing }, { data: booksCategory }] = await Promise.all([
      db.from("products").select("id").eq("slug", slug).maybeSingle(),
      // "books", not the separate "notes" (Study Notes) category — every resource synced from
      // ilmai.study (notes, textbook chapters, pairing schemes, guess papers alike) is a physical
      // printed product_type "book" here, so it belongs in the Books category for browsing too.
      // Looked up by slug, not a hardcoded id, so this still works if the category is ever
      // recreated with a different id (e.g. on a fresh environment).
      db.from("categories").select("id").eq("slug", "books").maybeSingle(),
    ]);
    const categoryIds = booksCategory ? [booksCategory.id] : [];
    const shortId = input.resourceId.replace(/-/g, "").slice(0, 12).toUpperCase();
    const description = `${input.pageCount} page${input.pageCount === 1 ? "" : "s"} · printed and delivered across Pakistan.`;

    const themes: { key: "light" | "dark"; label: string }[] = [];
    if (input.hasLightVersion) themes.push({ key: "light", label: "Light theme" });
    if (input.hasDarkVersion) themes.push({ key: "dark", label: "Dark theme" });
    if (!themes.length) themes.push({ key: "light", label: "Printed copy" }); // shouldn't happen — always a fallback
    // Print-on-demand, not real finite stock — a generous fixed count so it never shows
    // "out of stock"; there's no physical warehouse inventory to track for this product type.
    const variants = themes.map((theme, index) => ({
      sku: `NOTES-${shortId}-${theme.key.toUpperCase()}`,
      name: theme.label,
      priceMinor: input.priceMinor,
      currency: "PKR" as const,
      isDefault: index === 0,
      requiresShipping: true,
      stockQuantity: 500,
    }));

    let productId: string;
    if (existing) {
      productId = (
        await this.adminUpdate({
          id: existing.id,
          title: input.title,
          description,
          basePriceMinor: input.priceMinor,
          categoryIds,
          variants,
        })
      ).id;
    } else {
      try {
        productId = (
          await this.adminCreate({
            slug,
            title: input.title,
            description,
            productType: "book",
            status: "published",
            basePriceMinor: input.priceMinor,
            currency: "PKR",
            deliveryFeeMinor: 0,
            isFeatured: false,
            categoryIds,
            variants,
          })
        ).id;
      } catch (error) {
        // Another request can win the deterministic slug race between our
        // initial lookup and INSERT. Re-read the canonical product and let
        // the losing request continue instead of returning a duplicate error.
        const { data: raced } = await db.from("products").select("id").eq("slug", slug).maybeSingle();
        if (!raced) throw error;
        productId = raced.id;
        await this.adminUpdate({
          id: productId,
          title: input.title,
          description,
          basePriceMinor: input.priceMinor,
          categoryIds,
          variants,
        });
      }
    }

    await replaceAutoCover(db, productId, input.coverSvg);

    return { id: productId, slug, url: `${siteConfig.url}/store/${slug}` };
  },

  async adminDelete(productId: string): Promise<void> {
    const { error } = await createSupabaseAdminClient().from("products").delete().eq("id", productId);
    if (error) throw productDeleteError(error);
  },

  // ── Seller-scoped: every query below is filtered to seller_id = sellerId,
  // both for listing (so a seller only ever sees their own catalog) and for
  // update/delete (so even a tampered request body naming another
  // product's id can never touch a product this seller doesn't own — the
  // ownership check lives in the query itself, not just in app logic). ──

  async sellerList(sellerId: string): Promise<Product[]> {
    const { data, error } = await createSupabaseAdminClient().from("products").select(select).eq("seller_id", sellerId).order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return Promise.all((data ?? []).map(mapProduct));
  },

  async sellerGetById(sellerId: string, id: string): Promise<Product> {
    const { data, error } = await createSupabaseAdminClient().from("products").select(select).eq("id", id).eq("seller_id", sellerId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new NotFoundError("Product not found.");
    return mapProduct(data);
  },

  async sellerCreate(sellerId: string, input: z.infer<typeof adminCreateProductSchema>): Promise<Product> {
    const db = createSupabaseAdminClient();
    // A seller-created listing starts in 'draft' regardless of what the
    // form sent — only an admin publishes it
    // deliberately rather than a seller being able to go live unmoderated.
    const { data, error } = await db.from("products").insert({ slug: input.slug, title: input.title, description: input.description, product_type: input.productType, status: "draft", base_price_minor: input.basePriceMinor, currency: input.currency, compare_at_price_minor: input.compareAtPriceMinor ?? null, delivery_fee_minor: input.deliveryFeeMinor ?? 0, is_featured: false, seller_id: sellerId, metadata: adTargetingMetadata(input) }).select("id").single();
    if (error) throw productWriteError(error);
    if (!data) throw new ValidationError("Product could not be created.");
    const { data: variants, error: variantsError } = await db.from("product_variants").insert(input.variants.map((v) => ({ product_id: data.id, sku: v.sku, name: v.name, price_minor: v.priceMinor, currency: v.currency, is_default: v.isDefault, requires_shipping: v.requiresShipping, weight_grams: v.weightGrams }))).select("id,requires_shipping");
    if (variantsError) throw productWriteError(variantsError);
    const stockRows = stockRowsFor(variants, input.variants);
    if (stockRows.length) { const { error: stockError } = await db.from("inventory_items").insert(stockRows); if (stockError) throw new ValidationError(stockError.message); }
    await saveCategoryLinks(db, data.id, input.categoryIds);
    const { data: full, error: readError } = await db.from("products").select(select).eq("id", data.id).single();
    if (readError || !full) throw new AppError(readError?.message ?? "Product could not be loaded.", 500);
    return mapProduct(full);
  },

  async sellerUpdate(sellerId: string, input: z.infer<typeof adminUpdateProductSchema>): Promise<Product> {
    const db = createSupabaseAdminClient();
    const { id, variants, categoryIds, adCollectionId: ignoredCollection, status: _status, isFeatured: _isFeatured, adFilters, adAudience, adCategory, adGradeLevel, fulfillmentMode, ...fields } = input;
    void ignoredCollection; void _status; void _isFeatured; // a seller edits their listing's content, not its publish/featured state — admin-only.
    const previous = await db.from("products").select("metadata,updated_at,product_categories(category_id)").eq("id",id).eq("seller_id",sellerId).single();
    if (previous.error || !previous.data) throw new NotFoundError("Product not found.");
    void fulfillmentMode; // Only administrators can opt a product into courier booking.
    const update: Raw = { status:"draft", metadata: { ...previous.data.metadata, ...adTargetingMetadata({ adFilters, adAudience, adCategory, adGradeLevel }), fulfillment_mode:"seller" } };
    for (const [key, value] of Object.entries(fields)) if (value !== undefined) update[key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)] = value;
    const { data: updated, error } = await db.from("products").update(update).eq("id", id).eq("updated_at",previous.data.updated_at).eq("seller_id", sellerId).select("id");
    if (error) throw productWriteError(error);
    if (!updated?.length) throw new NotFoundError("Product not found.");
    if (variants) await syncVariants(db, id, variants);
    if (categoryIds) await saveCategoryLinks(db, id, categoryIds, previous.data.product_categories);
    const { data, error: readError } = await db.from("products").select(select).eq("id", id).single();
    if (readError || !data) throw new NotFoundError("Product not found.");
    return mapProduct(data);
  },

  async sellerDelete(sellerId: string, productId: string): Promise<void> {
    const { data: deleted, error } = await createSupabaseAdminClient().from("products").delete().eq("id", productId).eq("seller_id", sellerId).select("id");
    if (error) throw productDeleteError(error);
    if (!deleted?.length) throw new NotFoundError("Product not found.");
  },
};
