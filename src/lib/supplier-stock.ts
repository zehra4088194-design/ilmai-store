import { z } from "zod";
import type { ImportInfo } from "./hhc";

export const providers = ["hhc", "gelato", "markaz","apna"] as const;
export type Supplier = (typeof providers)[number];
export type Report = {
  checked: number;
  updated: number;
  hidden: number;
  skipped: number;
  failed: number;
  more: boolean;
  message?: string;
};
export type Controls = {
  provider: Supplier;
  auto_hide: boolean;
  auto_sync: boolean;
  last_run: string | null;
  report: Partial<Report>;
};
export function validQuantity(raw: unknown): number | undefined {
  if (
    typeof raw !== "number" &&
    !(typeof raw === "string" && /^\d+$/.test(raw))
  )
    return;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 && n <= 2147483647 ? n : undefined;
}
const id = z
  .union([z.string().regex(/^\d+$/), z.number()])
  .transform(Number)
  .pipe(z.number().int().positive());
const option = z.object({
  id,
  status: z.unknown(),
  quantity: z.unknown().optional(),
});
const stock = z.object({
  id,
  quantity: z.unknown().optional(),
  stock_status_name: z.string().nullish(),
  variations: z.array(option).nullish(),
});

// The detail endpoint may wrap a single record in data. Search is only a
// discovery fallback. Never trust the first result or an approximate title.
export function hhcRecord(raw: unknown, productId: number) {
  const data = (raw as { data?: unknown })?.data ?? raw;
  const records = Array.isArray(data) ? data : [data];
  const found = records.filter((r) => r && String(r.id) === String(productId));
  if (found.length !== 1) return;
  return found[0];
}
export function hhcQuantities(
  raw: unknown,
  source: ImportInfo,
  skus: string[],
) {
  const p = stock.safeParse(raw);
  if (!p.success || p.data.id !== source.id || !skus.length) return;
  const result: Record<string, number> = {};
  for (const sku of skus) {
    const link = source.skus[sku];
    if (
      !link ||
      link.product_id !== source.id ||
      sku !== "HHC-" + source.id + "-" + (link.variation_id ?? 0)
    )
      return;
    if (
      /^out[ _-]of[ _-]stock$/i.test(p.data.stock_status_name?.trim() ?? "")
    ) {
      result[sku] = 0;
      continue;
    }
    let q = p.data.quantity;
    if (link.variation_id) {
      const matches = p.data.variations?.filter(
        (v) => v.id === link.variation_id,
      );
      if (matches?.length !== 1) return;
      const v = matches[0]!;
      if (v.status === false || v.status === 0 || v.status === "0") q = 0;
      else if (v.status === true || v.status === 1 || v.status === "1")
        q = v.quantity;
      else return;
    }
    const n = validQuantity(q);
    if (n === undefined) return;
    result[sku] = n;
  }
  return result;
}

const regions = ["US-CA", "SA", "OC", "AS", "UK", "EU", "ROW"];
const batch = z.object({ productsAvailability: z.array(z.unknown()) });
const availability = z.object({
  productUid: z.string(),
  availability: z.array(
    z.object({
      stockRegionUid: z.string(),
      status: z.string(),
    }),
  ),
});
// A country-specific shortage must not take the entire international listing
// offline. Unknown / print-on-demand statuses stay under the existing quote flow.
export function gelatoAvailability(raw: unknown) {
  const result = new Map<string, boolean>();
  const seen = new Set<string>();
  for (const value of batch.parse(raw).productsAvailability) {
    const row = availability.safeParse(value);
    if (!row.success) continue;
    const { productUid, availability: areas } = row.data;
    if (seen.has(productUid)) {
      result.delete(productUid);
      continue;
    }
    seen.add(productUid);
    const ids = new Set(areas.map((a) => a.stockRegionUid));
    if (ids.size !== areas.length) continue;
    if (areas.some((a) => a.status === "in-stock"))
      result.set(productUid, false);
    else if (
      regions.every((r) => ids.has(r)) &&
      areas.every((a) =>
        ["out-of-stock", "out-of-stock-replenishable"].includes(a.status),
      )
    )
      result.set(productUid, true);
  }
  return result;
}
