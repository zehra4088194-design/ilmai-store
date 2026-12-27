import "server-only";

import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { getPlatformSettings } from "@/lib/platform-settings/server";
import { CJError, type Listing } from "@/lib/cj";
import {
  costs,
  freshOption,
  orderPayload,
  allowSend,
  preflight,
  createdCJ,
  trackCJ,
  type CJOrder,
} from "@/lib/cj-order";
import { listing, liveItem } from "./CJCatalog";
import { cj } from "./CJClient";
import { initializeCard, checkCard } from "./InternationalCards";
import { reachable } from "./CJDelivery";

export const cjEnv = () =>
  process.env.CJ_PAYMENT_ENV === "production" ? "production" : "sandbox";
export const cjReady = () =>
  Boolean(
    process.env.CJ_API_KEY?.trim() &&
      process.env.SAFEPAY_API_KEY?.trim() &&
      process.env.SAFEPAY_SECRET_KEY?.trim(),
  );
export async function cjOrder(id: string, buyer?: string): Promise<CJOrder> {
  let q = db().from("cj_orders").select("*").eq("id", id);
  if (buyer) q = q.eq("buyer", buyer);
  const { data, error } = await q.single();
  if (error || !data) throw new CJError("Order unavailable.");
  return data;
}
async function change(
  o: CJOrder,
  state: string,
  fields: Record<string, unknown> = {},
) {
  let query = db()
    .from("cj_orders")
    .update({ ...fields, state, checked_at: new Date().toISOString() })
    .eq("id", o.id)
    .eq("state", o.state)
    .eq("environment", o.environment);
  if (state === "sending")
    query = query
      .is("supplier_id", null)
      .is("approved_by", null)
      .eq("tracker", o.tracker!);
  const { data, error } = await query.select("id").single();
  if (error || !data)
    throw new CJError("Order changed or already processing. Reload to check.");
}
async function quote(
  p: Listing,
  vid: string,
  qty: number,
  a: CJOrder["recipient"],
  method?: string,
) {
  const v = freshOption(
    p,
    (await liveItem(p.pid, p.origin)).variants,
    vid,
    qty,
  );
  if (!(await reachable(v.sku, p.origin, a.country, true)))
    throw new CJError("This product cannot ship to the selected destination.");
  const shipping = await cj("logistic/freightCalculate", undefined, {
    startCountryCode: p.origin,
    endCountryCode: a.country,
    zip: a.postCode,
    products: [{ vid, quantity: qty }],
  });
  const { exchangeRate: r } = await getPlatformSettings();
  if (
    r.mode === "auto" &&
    (!r.fetchedAt || !(Date.parse(r.fetchedAt) >= Date.now() - 72 * 3600000))
  )
    throw new CJError("Please update the store exchange rate.");
  return {
    quote: costs(shipping, p, v, qty, r.usdToPkr, method),
    available: v.stock!,
  };
}
export async function cjEstimate(
  buyer: string,
  id: string,
  vid: string,
  quantity: number,
  recipient: CJOrder["recipient"],
) {
  const p = await listing(id);
  const { quote: q } = await quote(p, vid, quantity, recipient);
  const { error, data } = await db()
    .from("cj_orders")
    .insert({
      buyer,
      product: id,
      vid,
      quantity,
      recipient,
      quote: q,
      environment: cjEnv(),
    })
    .select("id")
    .single();
  if (error || !data) throw new CJError("Could not save quote.");
  return {
    id: data.id,
    goods: q.goods,
    freight: q.freight,
    total: q.total,
    name: q.name,
    days: q.days,
  };
}
async function verify(o: CJOrder) {
  const p = await listing(o.product);
  const current = await quote(p, o.vid, o.quantity, o.recipient, o.quote.name);
  preflight(o, current.quote);
  return current.available;
}
export async function cjCheckout(o: CJOrder) {
  if (
    !cjReady() ||
    o.environment !== cjEnv() ||
    o.state !== "quoted" ||
    Date.now() - Date.parse(o.created_at) > 600000
  )
    throw new CJError(
      "Checkout unavailable or quote expired. Get a new quote.",
    );
  const available = await verify(o);
  const lock = await db().rpc("cj_begin_checkout", {
    p_id: o.id,
    p_buyer: o.buyer,
    p_environment: cjEnv(),
    p_available: available,
  });
  if (lock.error || lock.data !== true)
    throw new CJError("Stock reserved, quote expired or already in checkout.");
  const card = await initializeCard(o, cjEnv(), "/international/cj");
  await change({ ...o, state: "initializing" }, "payment_pending", {
    tracker: card.token,
  });
  return card.url;
}
async function paid(o: CJOrder) {
  return (
    o.environment === cjEnv() &&
    !!o.tracker &&
    !!process.env.SAFEPAY_SECRET_KEY?.trim() &&
    (await checkCard(o, cjEnv()))
  );
}
export async function refreshCJ(o: CJOrder, admin = false) {
  if (o.environment !== cjEnv())
    throw new CJError("Check the payment environment.");
  if (o.state === "payment_pending") {
    if (await paid(o))
      await change(o, "paid", { paid_at: new Date().toISOString() });
    else await change(o, o.state);
  } else if (
    o.state === "submitted" ||
    (admin && ["sending", "review"].includes(o.state))
  ) {
    const raw = await cj("shopping/order/getOrderDetail", {
      orderId: o.supplier_id || o.id,
    });
    const match = trackCJ(raw, o);
    await change(
      o,
      ["DELIVERED", "COMPLETED", "CANCELLED", "CANCELED"].includes(
        match.tracking.status,
      )
        ? "closed"
        : "submitted",
      match,
    );
  }
}
export async function decideCJ(o: CJOrder, admin: string, approve: boolean) {
  if (o.state !== "paid" || o.supplier_id || o.approved_by)
    throw new CJError("No pending decision on this order.");
  const decision = {
    approved_by: admin,
    decision_at: new Date().toISOString(),
  };
  if (!approve) return change(o, "declined", decision);
  if (!allowSend(o, cjEnv()) || !(await paid(o)))
    throw new CJError("Live Safepay payment could not be verified.");
  await verify(o);
  const payload = orderPayload(o);
  // This is the ONLY write to CJ. Atomic claim even with concurrent admin sessions.
  await change(o, "sending", decision);
  const claimed = { ...o, state: "sending" };
  try {
    const result = await cj("shopping/order/createOrderV3", undefined, payload);
    const supplier_id = createdCJ(result, o.id);
    await change(claimed, "submitted", { supplier_id });
  } catch {
    await change(claimed, "review").catch(() => {});
    throw new CJError(
      "Submission uncertain. Check My CJ or reconcile by order reference. Do not submit again.",
    );
  }
}
