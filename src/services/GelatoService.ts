import "server-only";
import { z } from "zod";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { getPlatformSettings } from "@/lib/platform-settings/server";
import {
  PrintError,
  calculate,
  confirmedPayment,
  canSubmit,
  shipment,
  uid,
  type PrintOrder,
  type Product,
} from "@/lib/gelato";
import { StorageService } from "./StorageService";

export const environment = () =>
  process.env.GELATO_PAYMENT_ENV === "production" ? "production" : "sandbox";
export const ready = () =>
  Boolean(
    process.env.SAFEPAY_API_KEY?.trim() &&
    process.env.SAFEPAY_SECRET_KEY?.trim() &&
    process.env.GELATO_API_KEY?.trim(),
  );
async function json(
  url: string,
  headers: Record<string, string>,
  body?: unknown,
) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { ...headers, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new PrintError(
      (url.includes("gelatoapis.com") ? "Gelato" : "Safepay") +
        " returned HTTP " +
        response.status +
        ". Check configuration and request details.",
    );
  return response.json();
}
async function gelato(path: string, body?: unknown) {
  const key = process.env.GELATO_API_KEY?.trim();
  if (!key) throw new PrintError("Missing Gelato configuration.");
  const base = path.startsWith("orders")
    ? "https://order.gelatoapis.com/v4/"
    : "https://product.gelatoapis.com/v3/";
  return json(base + path, { "X-API-KEY": key }, body);
}
export async function readGelatoStock(products:string[]) {
  return gelato("stock/region-availability",{products});
}
export async function catalogs() {
  return z
    .array(z.object({ catalogUid: uid, title: z.string() }))
    .parse(await gelato("catalogs"));
}
export async function variants(catalog: string, offset: number) {
  return z
    .object({ products: z.array(z.object({ productUid: uid })) })
    .parse(
      await gelato(
        "catalogs/" + encodeURIComponent(catalog) + "/products:search",
        { limit: 30, offset },
      ),
    ).products;
}
async function validate(file: File, allowPdf: boolean) {
  if (
    !(file instanceof File) ||
    !file.size ||
    file.size > (allowPdf ? 20 : 4) * 1024 * 1024
  )
    throw new PrintError("Use artwork up to 20 MB and a preview up to 4 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const type =
    bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      ? "image/png"
      : bytes.subarray(0, 3).toString("hex") === "ffd8ff"
        ? "image/jpeg"
        : allowPdf && bytes.subarray(0, 5).toString() === "%PDF-"
          ? "application/pdf"
          : null;
  if (!type) throw new PrintError("Use PNG or JPEG. Artwork can also be PDF.");
  return {
    bytes,
    type,
    filename: "gelato/" + crypto.randomUUID() + "." + type.split("/")[1],
  };
}

export async function replacePreview(id: string, file: File) {
  const { data: product, error } = await db()
    .from("gelato_products")
    .select("preview")
    .eq("id", id)
    .single();
  if (error || !product) throw new PrintError("Product not found.");
  const image = await validate(file, false);
  const { key } = await StorageService.uploadProductMedia(
    image.filename,
    image.bytes,
    image.type,
  );
  const changed = await db()
    .from("gelato_products")
    .update({ preview: key })
    .eq("id", id)
    .eq("preview", product.preview)
    .select("id")
    .maybeSingle();
  // On an ambiguous network failure the new image may already be live.
  if (changed.error)
    throw new PrintError("Refresh to check whether the cover was saved.");
  if (!changed.data) {
    await StorageService.delete(key).catch(() => undefined);
    throw new PrintError("Cover changed. Refresh before trying again.");
  }
  // Other versions may still be referenced by orders or a cached storefront.
}
export async function addProduct(
  title: string,
  productUid: string,
  markup: number,
  art: File,
  preview: File,
) {
  const p = await gelato("products/" + encodeURIComponent(productUid));
  if (p.productUid !== productUid) throw new PrintError("Invalid product.");
  const a = await validate(art, true),
    b = await validate(preview, false);
  const { key: artwork } = await StorageService.uploadDigitalFile(
    a.filename,
    a.bytes,
    a.type,
  );
  let key: string | undefined;
  try {
    key = (await StorageService.uploadProductMedia(b.filename, b.bytes, b.type))
      .key;
    const { error } = await db().from("gelato_products").insert({
      title,
      uid: productUid,
      artwork,
      preview: key,
      markup_cents: markup,
    });
    if (error) throw error;
  } catch (e) {
    await Promise.allSettled([
      StorageService.delete(artwork),
      ...(key ? [StorageService.delete(key)] : []),
    ]);
    throw e;
  }
}
export async function getProduct(
  id: string,
  published = true,
): Promise<Product> {
  let query = db().from("gelato_products").select("*").eq("id", id);
  if (published) query = query.eq("published", true);
  const { data, error } = await query.single();
  if (error || !data || (published && data.stock_out)) throw new PrintError("Product unavailable.");
  return data;
}
export async function getOrder(
  id: string,
  buyer?: string,
): Promise<PrintOrder> {
  let query = db().from("gelato_orders").select("*").eq("id", id);
  if (buyer) query = query.eq("buyer", buyer);
  const { data, error } = await query.single();
  if (error || !data) throw new PrintError("Order unavailable.");
  return data;
}
async function change(
  o: PrintOrder,
  state: string,
  values: Record<string, unknown> = {},
) {
  const { data, error } = await db()
    .from("gelato_orders")
    .update({ ...values, state, checked_at: new Date().toISOString() })
    .eq("id", o.id)
    .eq("state", o.state)
    .select("id")
    .single();
  if (error || !data)
    throw new PrintError("Order changed or busy. Reload before continuing.");
}
async function item(id: string, p: Product) {
  return {
    itemReferenceId: id,
    productUid: p.uid,
    quantity: 1,
    files: [
      {
        type: "default",
        url: await StorageService.getProductMediaUrl(p.artwork),
      },
    ],
  };
}
async function quote(
  id: string,
  buyer: string,
  p: Product,
  recipient: PrintOrder["recipient"],
  method?: string,
) {
  const result = await gelato("orders:quote", {
    orderReferenceId: id,
    customerReferenceId: buyer,
    currency: "USD",
    allowMultipleQuotes: false,
    recipient,
    products: [await item(id, p)],
  });
  const { exchangeRate } = await getPlatformSettings();
  if (
    exchangeRate.mode === "auto" &&
    (!exchangeRate.fetchedAt ||
      !(Date.parse(exchangeRate.fetchedAt) >= Date.now() - 72 * 3600000))
  )
    throw new PrintError(
      "Store exchange rate is out of date. Contact support.",
    );
  return calculate(result, p, exchangeRate.usdToPkr, method);
}
export async function estimate(
  buyer: string,
  product: string,
  recipient: PrintOrder["recipient"],
) {
  const id = crypto.randomUUID(),
    p = await getProduct(product);
  const costs = await quote(id, buyer, p, recipient);
  const { error } = await db().from("gelato_orders").insert({
    id,
    buyer,
    product,
    recipient,
    quote: costs,
    environment: environment(),
  });
  if (error) throw error;
  return { id, costs };
}
// Safepay v3, Passport v2 and Reporter. Never accept payment state from a browser.
function api() {
  return environment() === "production"
    ? "https://api.getsafepay.com"
    : "https://sandbox.api.getsafepay.com";
}
function auth() {
  return { "x-sfpy-merchant-secret": process.env.SAFEPAY_SECRET_KEY!.trim() };
}
export async function checkout(o: PrintOrder) {
  if (
    !ready() ||
    o.state !== "quoted" ||
    o.environment !== environment() ||
    Date.now() - Date.parse(o.created_at) > 600000
  )
    throw new PrintError(
      "Checkout unavailable or quote expired. Request a new quote.",
    );
  await getProduct(o.product);
  await change(o, "initializing");
  const init = await json(api() + "/order/payments/v3/", auth(), {
    merchant_api_key: process.env.SAFEPAY_API_KEY!.trim(),
    intent: "CYBERSOURCE",
    mode: "payment",
    currency: "PKR",
    amount: o.quote.total,
  });
  const t = z
    .object({
      token: z.string().regex(/^track_[\w-]+$/),
      checkout_secret: z.string().min(1),
    })
    .parse(init.data?.tracker);
  const pass = await json(
    api() + "/order/passport/v2/token",
    { "x-sfpy-checkout-secret": t.checkout_secret },
    { tracker: t.token, purpose: "checkout" },
  );
  if (pass.data?.tracker !== t.token || !pass.data?.token)
    throw new PrintError("Checkout authorization failed.");
  const back = new URL(
    "/international",
    process.env.NEXT_PUBLIC_STORE_URL || "https://ilmai.store",
  ).href;
  const params = new URLSearchParams({
    environment: environment(),
    tbt: pass.data.token,
    tracker: t.token,
    source: "hosted",
    order_id: o.id,
    cancel_url: back,
    redirect_url: back + "?order=" + o.id,
  });
  await change({ ...o, state: "initializing" }, "payment_pending", {
    tracker: t.token,
  });
  return (
    (environment() === "production" ? "https://getsafepay.com" : api()) +
    "/embedded/?" +
    params
  );
}
async function paid(o: PrintOrder) {
  if (!ready() || environment() !== o.environment || !o.tracker) return false;
  const result = await json(
    api() + "/reporter/api/v1/payments/" + encodeURIComponent(o.tracker),
    auth(),
  );
  return confirmedPayment(result.data?.tracker ?? result.data, o);
}
export async function refresh(o: PrintOrder) {
  if (o.state === "payment_pending") {
    if (await paid(o))
      await change(o, "paid", { paid_at: new Date().toISOString() });
    else await change(o, o.state);
  } else if (o.state === "submitted" && o.supplier_id) {
    const tracking = shipment(
      await gelato("orders/" + encodeURIComponent(o.supplier_id)),
      o,
    );
    await change(
      o,
      ["delivered", "canceled", "cancelled"].includes(tracking.status)
        ? "closed"
        : "submitted",
      { tracking },
    );
  }
}
export async function decide(o: PrintOrder, admin: string, approve: boolean) {
  if (o.state !== "paid")
    throw new PrintError("This order is not awaiting approval.");
  if (!approve) return change(o, "declined", { approved_by: admin });
  if (
    environment() !== "production" ||
    o.environment !== "production" ||
    !(await paid(o))
  )
    throw new PrintError("Live payment could not be verified.");
  const p = await getProduct(o.product, false);
  const fresh = await quote(o.id, o.buyer, p, o.recipient, o.quote.method);
  if (!canSubmit(o, true, fresh))
    throw new PrintError(
      "Supplier cost increased. Review this order manually.",
    );
  const payload = {
    orderType: "order",
    orderReferenceId: o.id,
    customerReferenceId: o.buyer,
    currency: "USD",
    items: [await item(o.id, p)],
    shippingAddress: o.recipient,
    shipmentMethodUid: fresh.method,
  };
  // Single winner, even across processes. Never retry an ambiguous supplier POST.
  await change(o, "sending", { approved_by: admin });
  const claimed = { ...o, state: "sending" };
  try {
    const result = await gelato("orders", payload);
    if (result.orderReferenceId !== o.id || !uid.safeParse(result.id).success)
      throw Error();
    await change(claimed, "submitted", { supplier_id: result.id });
  } catch {
    await change(claimed, "review").catch(() => {});
    throw new PrintError(
      "Submission uncertain. Check Gelato by order reference. Do not rebook.",
    );
  }
}
