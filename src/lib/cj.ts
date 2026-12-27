import { z } from "zod";
export class CJError extends Error {}
export const cjId = z.string().regex(/^[\w-]{1,50}$/);
export const country = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/);
export const markup = z.number().int().min(0).max(1000000);
export type Variant = {
  vid: string;
  sku: string;
  name: string;
  image: string;
  cost: number;
  stock: number | null;
};
export type Listing = {
  id: string;
  brand?: string | null;
  company?: string | null;
  category?: string | null;
  store_category?: string | null;
  pid: string;
  origin: string;
  title: string;
  description: string;
  images: string[];
  cover: string | null;
  variants: Variant[];
  markup_cents: number;
  published: boolean;
  stock_out: boolean;
  checked_at: string;
  created_at: string;
};
export type SearchResult = {
  pid: string;
  title: string;
  image: string;
  sku: string;
  price: string;
};
export function unwrapCJ(raw: unknown) {
  const r = z
    .object({
      code: z.number(),
      result: z.boolean().optional(),
      success: z.boolean().optional(),
      data: z.unknown(),
    })
    .safeParse(raw);
  if (
    !r.success ||
    r.data.code !== 200 ||
    r.data.result === false ||
    r.data.success === false ||
    r.data.data == null
  ) {
    const code = r.success ? r.data.code : 0;
    throw new CJError(
      code === 1600200
        ? "CJ rate limit reached. Retry later."
        : "CJ could not complete this request" +
          (code ? " (" + code + ")" : "") +
          ". Check API permissions and input.",
    );
  }
  return r.data.data;
}
export function cents(n: unknown) {
  if (
    (typeof n !== "number" && typeof n !== "string") ||
    !/^\d{1,7}(\.\d{1,8})?$/.test(String(n))
  )
    throw new CJError("No reliable USD price.");
  return Math.ceil(Number(n) * 100 - 1e-8);
}
export function photo(url: unknown) {
  if (typeof url !== "string" || url.length > 2048) return "";
  try {
    const u = new URL(url);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      /(^|\.)(cjdropshipping\.com|cjcommerce\.com|aliyuncs\.com|cjpacket\.com|cjimg\.com|cjdropshipping\.cn)$/i.test(
        u.hostname,
      )
    )
      return u.href;
  } catch {
    return "";
  }
  return "";
}
export function catalog(raw: unknown) {
  const data = z
    .object({
      content: z.array(
        z.object({ productList: z.array(z.unknown()).nullish() }),
      ),
      totalPages: z.coerce.number().int().nonnegative(),
    })
    .parse(raw);
  const items: SearchResult[] = [];
  for (const value of data.content.flatMap((c) => c.productList ?? [])) {
    const r = z
      .object({
        id: cjId,
        nameEn: z.string().trim().min(1),
        sku: z.string(),
        bigImage: z.unknown(),
        sellPrice: z.union([z.string(), z.number()]).nullish(),
      })
      .safeParse(value);
    if (r.success && !items.some((i) => i.pid === r.data.id)) {
      const p = r.data;
      items.push({
        pid: p.id,
        title: p.nameEn.slice(0, 240),
        sku: p.sku,
        image: photo(p.bigImage),
        price: String(p.sellPrice ?? ""),
      });
    }
  }
  return { items, pages: Math.min(data.totalPages, 1000) };
}
const quantity = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.number().int().min(0).max(2147483647));
export function inventory(raw: unknown, origin: string) {
  const rows = z
    .object({
      variantInventories: z.array(
        z.object({
          vid: cjId,
          inventory: z
            .array(z.object({ countryCode: country, totalInventory: quantity }))
            .nullish(),
        }),
      ),
    })
    .parse(raw);
  const out = new Map<string, number | null>();
  for (const item of rows.variantInventories) {
    const at = item.inventory?.filter((x) => x.countryCode === origin) ?? [];
    if (out.has(item.vid) || at.length > 1)
      throw new CJError("CJ returned duplicate stock rows.");
    out.set(item.vid, at[0]?.totalInventory ?? null);
  }
  return out;
}
export function detail(
  raw: unknown,
  pid: string,
  stock: Map<string, number | null>,
) {
  const p = z
    .object({
      pid: cjId,
      productNameEn: z.string().trim().min(1),
      status: z.union([z.literal(3), z.literal("3")]),
      bigImage: z.unknown(),
      productImageSet: z.array(z.string()).nullish(),
      description: z.string().nullish(),
      variants: z
        .array(
          z.object({
            vid: cjId,
            pid: cjId,
            variantSku: z.string().trim().min(1).max(200),
            variantKey: z.string().nullish(),
            variantNameEn: z.string().nullish(),
            variantImage: z.unknown().optional(),
            variantSellPrice: z.unknown(),
          }),
        )
        .min(1)
        .max(1000),
    })
    .safeParse(raw);
  if (!p.success || p.data.pid !== pid)
    throw new CJError(
      "CJ product is unavailable or incomplete. Check its ID and sale status.",
    );
  const item = p.data,
    seen = new Set<string>();
  const variants = item.variants.map((v) => {
    const cost = cents(v.variantSellPrice);
    if (v.pid !== pid || seen.has(v.vid) || cost < 1)
      throw new CJError("Check CJ options and prices.");
    seen.add(v.vid);
    return {
      vid: v.vid,
      sku: v.variantSku,
      name: (v.variantKey || v.variantNameEn || v.variantSku).slice(0, 200),
      cost,
      stock: stock.get(v.vid) ?? null,
      image: photo(v.variantImage),
    };
  });
  const images = [
    ...new Set(
      [
        item.bigImage,
        ...(item.productImageSet ?? []),
        ...variants.map((v) => v.image),
      ]
        .map(photo)
        .filter(Boolean),
    ),
  ].slice(0, 30);
  // Only display plain text. Never render supplier markup.
  const description = (item.description ?? "")
    .slice(0, 100000)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 3500);
  return {
    title: item.productNameEn.slice(0, 240),
    description,
    images,
    variants,
  };
}
// Unknown stock must not unhide a product or replace the last known count with zero.
export function updateStock(
  existing: Variant[],
  stock: Map<string, number | null>,
  wasOut: boolean,
) {
  let checked = 0,
    positive = false;
  const variants = existing.map((v) => {
    const amount = stock.get(v.vid);
    if (amount == null) return v;
    checked++;
    if (amount > 0) positive = true;
    return { ...v, stock: amount };
  });
  if (!checked)
    throw new CJError("CJ did not report stock for the selected warehouse.");
  return {
    variants,
    stock_out: !positive && (checked === variants.length || wasOut),
    unknown: variants.length - checked,
  };
}
