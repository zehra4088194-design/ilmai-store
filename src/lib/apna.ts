import { ValidationError } from "./errors";

export type ApnaLink = { product_id: number; variant_id?: number };
export type ApnaInfo = {
  id: number;
  skus: Record<string, ApnaLink>;
  images: string[];
};
type Json = Record<string, unknown>;
export function record(v: unknown): Json {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
}
export function display(v: unknown) {
  return typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
}
export function numeric(v: unknown) {
  const s = display(v);
  if (!/^-?\d+(?:\.\d+)?$/.test(s) || !Number.isFinite(Number(s))) return;
  return Number(s);
}
function idOf(v: unknown) {
  const n = numeric(v);
  if (!n || n < 1 || !Number.isSafeInteger(n))
    throw new ValidationError("ApnaDropship did not return a valid ID.");
  return n;
}
function photo(v: unknown) {
  const obj = record(v);
  const path = display(obj.image_url ?? obj.url ?? obj.path ?? obj.image ?? v);
  if (!path || /[\\\s]/.test(path) || path.startsWith("//")) return;
  try {
    const u = new URL(path, "https://apnadropshipping.com/storage/");
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      u.href.length <= 2048
    )
      return u.href;
  } catch {
    /* ignore invalid images */
  }
}
function gallery(p: Json) {
  const fields = [
    p.image_url,
    p.main_image_url,
    p.thumbnail_url,
    p.image,
    p.main_image,
    p.thumbnail,
    p.images,
    p.gallery,
    p.gallery_images,
    p.image_urls,
  ];
  return [
    ...new Set(
      fields
        .flat()
        .map(photo)
        .filter((s): s is string => !!s),
    ),
  ].slice(0, 24);
}
function cost(p: Json) {
  const amount = numeric(
    p.wholesale_price ??
      p.reseller_price ??
      p.cost_price ??
      p.price ??
      p.wholesale,
  );
  return amount && amount > 0 && amount < 20000000
    ? Math.round(amount * 100)
    : undefined;
}
function soldOut(p: Json) {
  return (
    [p.in_stock, p.is_active, p.is_available].some(
      (v) => v === false || v === 0 || v === "0" || v === "false",
    ) ||
    ["out_of_stock", "inactive", "discontinued", "sold_out"].includes(
      display(p.stock_status ?? p.status).toLowerCase(),
    )
  );
}
function units(p: Json) {
  if (soldOut(p)) return 0;
  const n = numeric(
    p.stock_quantity ??
      p.stock_qty ??
      p.available_stock ??
      p.stock ??
      p.quantity ??
      p.qty,
  );
  return n !== undefined && Number.isSafeInteger(n) && n >= 0 && n <= 2147483647
    ? n
    : undefined;
}
export function apnaSku(link: ApnaLink) {
  return (
    "APNA-" +
    idOf(link.product_id) +
    (link.variant_id == null ? "" : "-" + idOf(link.variant_id))
  );
}
function optionList(p: Json) {
  const v = p.variants ?? p.variations ?? p.product_variants;
  if (v != null && !Array.isArray(v))
    throw new ValidationError("Unrecognized ApnaDropship variant list.");
  if (
    !v?.length &&
    (p.has_variants === true ||
      p.has_variants === 1 ||
      Number(p.variants_count) > 0)
  )
    throw new ValidationError("Missing ApnaDropship variants.");
  return v?.length ? v.map(record) : [p];
}
function summary(p: Json) {
  const id = idOf(p.id ?? p.product_id);
  const title = display(p.name ?? p.product_name ?? p.title).slice(0, 200);
  const prices = [
    cost(p),
    ...(Array.isArray(p.variants)
      ? p.variants.map((v) => cost(record(v)))
      : []),
  ].filter((n): n is number => !!n);
  return {
    id,
    title: title || "Product #" + id,
    image: gallery(p)[0],
    priceMinor: prices.length ? Math.min(...prices) : undefined,
    stock: units(p),
  };
}
export function apnaPage(raw: unknown, page: number) {
  const r = record(raw),
    data = record(r.data);
  const body = data.products ?? r.products ?? r.data ?? raw;
  const list = Array.isArray(body) ? body : record(body).data;
  if (!Array.isArray(list))
    throw new ValidationError(
      "ApnaDropship returned an unrecognized catalog. Check the API response format.",
    );
  const last = numeric(
    record(body).last_page ??
      data.last_page ??
      r.last_page ??
      record(r.meta).last_page,
  );
  return {
    products: list.map((v) => summary(record(v))),
    more: last ? page < last : list.length === 20,
    page,
  };
}
export type ApnaPage = ReturnType<typeof apnaPage> & {
  existing: Record<number, string>;
};

export function apnaDetail(raw: unknown, expected: number) {
  const r = record(raw),
    data = record(r.data);
  const p = record(data.product ?? r.product ?? r.data ?? raw);
  const id = idOf(p.id ?? p.product_id);
  if (expected !== id)
    throw new ValidationError("ApnaDropship product ID changed.");
  const seen = new Set<string>();
  const options = optionList(p).map((v: Json) => {
    const link: ApnaLink =
      v === p
        ? { product_id: id }
        : { product_id: id, variant_id: idOf(v.id ?? v.variant_id) };
    if (v !== p && v.product_id != null && idOf(v.product_id) !== id)
      throw new ValidationError("Variant belongs to a different product.");
    const sku = apnaSku(link);
    if (seen.has(sku))
      throw new ValidationError("Duplicate variant returned by ApnaDropship.");
    seen.add(sku);
    const name =
      display(v.name ?? v.variant_name ?? v.label ?? v.title ?? v.sku) ||
      [v.color, v.size].map(display).filter(Boolean).join(" / ");
    return {
      sku,
      link,
      name: v === p ? "Standard" : (name || sku).slice(0, 120),
      stock: soldOut(p) ? 0 : units(v),
      cost: cost(v) ?? cost(p),
    };
  });
  return {
    id,
    options,
    title: display(p.name ?? p.product_name ?? p.title).slice(0, 200),
    description: display(p.description ?? p.short_description)
      .replace(/<[^>]*>/g, " ")
      .trim()
      .slice(0, 10000),
    images: gallery(p),
  };
}
export function apnaDraft(
  product: ReturnType<typeof apnaDetail>,
  margin: number,
  delivery: number,
  categoryIds: string[],
) {
  if (!product.title) throw new ValidationError("Missing product name.");
  const skus: ApnaInfo["skus"] = {};
  const variants = product.options.map((o, i) => {
    if (!o.cost)
      throw new ValidationError(
        "No wholesale price returned. Check product pricing.",
      );
    skus[o.sku] = o.link;
    return {
      sku: o.sku,
      name: o.name,
      requiresShipping: true,
      isDefault: i === 0,
      stockQuantity: o.stock ?? 0,
      priceMinor: o.cost + margin * 100,
      currency: "PKR",
    };
  });
  return {
    info: { id: product.id, images: product.images, skus },
    input: {
      slug: "apna-" + product.id,
      title: product.title,
      description: product.description,
      productType: "physical",
      status: "draft",
      currency: "PKR",
      categoryIds,
      variants,
      basePriceMinor: variants[0]!.priceMinor,
      deliveryFeeMinor: delivery * 100,
    },
  };
}
export function apnaStock(
  source: ApnaInfo,
  local: string[],
  product: ReturnType<typeof apnaDetail>,
) {
  if (!local.length || source.id !== product.id) return;
  const result: Record<string, number> = {};
  for (const sku of local) {
    const o = product.options.find((v) => v.sku === sku);
    const link = source.skus[sku];
    if (!o || o.stock === undefined || !link || apnaSku(link) !== sku) return;
    result[sku] = o.stock;
  }
  return result;
}
