/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";

import {apnaItems, type ApnaLinks} from "@/lib/apna-orders";
import {apnaSku} from "@/lib/apna";
import {parcel,reference,type Mapping} from "@/lib/hhc";
import {expired} from "@/lib/seller-plan";
import { sellerParcel, shipments, courierReply } from "@/lib/dispatch";
import { canCollect, pakistaniMobile } from "@/lib/cod";
import { randomInt } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { CartService } from "./CartService";
import { PromotionService } from "./PromotionService";
import { InventoryService } from "./InventoryService";
import { OrderAccessService } from "./OrderAccessService";
import { EmailService } from "./EmailService";
import { cardProcessingFeeMinor, computeShippingMinor, studyBasketDiscountMinor } from "@/lib/pricing";
import { getPlatformSettings } from "@/lib/platform-settings/server";
import { SHOPKEEPER_QR_PRODUCT_SLUG } from "@/constants/shopkeeper";
import type { Order } from "@/types/domain";
import type { z } from "zod";
import type { checkoutSchema, fulfillmentUpdateSchema } from "@/validators/commerce";

// Supabase's ungenerated response is contained and mapped below.
type Raw = Record<string, any>;
const select = "*, order_items(*), order_addresses(*), payments(provider, status, created_at)";
const money = (amountMinor: number, currency: string) => ({ amountMinor, currency });

function mapOrder(row: Raw): Order {
  const currency = row.currency ?? "PKR";
  const address = (type: string) => (row.order_addresses ?? []).find((a: Raw) => a.address_type === type);
  const mapAddress = (a: Raw | undefined) => a ? ({ id: a.id, fullName: a.full_name, phone: a.phone, line1: a.line1, line2: a.line2 ?? undefined, city: a.city, state: a.state ?? undefined, postalCode: a.postal_code ?? undefined, country: a.country }) : undefined;
  const latestPayment = (row.payments ?? []).slice().sort((a: Raw, b: Raw) => (a.created_at < b.created_at ? 1 : -1))[0];
  const metadata = (row.metadata ?? {}) as { card_processing_fee_minor?: unknown };
  const cardProcessingFeeMinorValue = typeof metadata.card_processing_fee_minor === "number" ? metadata.card_processing_fee_minor : 0;
  return { id: row.id, orderNumber: row.order_number, userId: row.user_id ?? undefined, status: row.status, paymentStatus: row.payment_status, fulfillmentStatus: row.fulfillment_status, items: (row.order_items ?? []).map((i: Raw) => ({ id: i.id, productId: i.product_id ?? undefined, variantId: i.variant_id ?? undefined, productName: i.product_name_snapshot, variantName: i.variant_name_snapshot ?? undefined, productType: i.product_type_snapshot, sku: i.sku_snapshot ?? undefined, unitPrice: money(i.unit_price_snapshot_minor, currency), quantity: i.quantity, lineTotal: money(i.line_total_minor, currency), providerPriceId: i.provider_price_id ?? undefined })), subtotal: money(row.subtotal_minor, currency), discount: money(row.discount_minor, currency), shipping: money(row.shipping_minor, currency), tax: money(row.tax_minor, currency), total: money(row.total_minor, currency), couponCode: row.coupon_code ?? undefined, customerEmail: row.customer_email, customerPhone: row.customer_phone ?? undefined, shippingAddress: mapAddress(address("shipping")), billingAddress: mapAddress(address("billing")), createdAt: row.created_at, checkoutProviderId: row.checkout_provider_id ?? undefined, checkoutUrl: row.checkout_url ?? undefined, shippingCarrier: row.shipping_carrier ?? undefined, trackingNumber: row.tracking_number ?? undefined, shippedAt: row.shipped_at ?? undefined, deliveredAt: row.delivered_at ?? undefined, sellerLines: row.metadata?.seller_lines ?? {}, markazSkus: row.metadata?.markaz_skus, apnaVariants: row.metadata?.apna_variants, apna: row.metadata?.apna, hhcVariants: row.metadata?.hhc_variants, hhc: row.metadata?.hhc, localVariants: row.metadata?.local_variants ?? [], parcels: row.metadata?.parcels ?? {}, bookingPending: Boolean(row.metadata?.booking), paymentProvider: row.metadata?.payment_method === "cod" ? "cod" : latestPayment?.provider, cardProcessingFeeMinor: cardProcessingFeeMinorValue };
}

async function currentUserId() { const { data: { user } } = await (await createSupabaseServerClient()).auth.getUser(); return user?.id; }

export const OrderService = {
  async sellerDeliveries(sellerId:string) {
    const {data,error}=await createSupabaseAdminClient().from("orders").select(select)
      .contains("metadata",{seller_ids:[sellerId]}).in("status",["pending","processing"])
      .order("created_at",{ascending:false});
    if (error) throw error;
    return data.flatMap(row=>sellerParcel(mapOrder(row),sellerId) ?? []);
  },

  async dispatchSellerParcel(sellerId:string,id:string,tracking:unknown,delivered:boolean) {
    const db=createSupabaseAdminClient();
    const {data:row,error}=await db.from("orders").select(select).eq("id",id)
      .contains("metadata",{seller_ids:[sellerId]}).maybeSingle();
    if (error || !row) return false;
    const order=mapOrder(row);
    const mine=sellerParcel(order,sellerId);
    if (!mine || order.hhc?.state==="awaiting_admin" || (!order.parcels?.hhc && ["preparing","sending"].includes(row.metadata?.hhc?.state) && Date.now()-Date.parse(row.updated_at)<60000) || order.bookingPending || mine.tracking?.deliveredAt || !!mine.tracking!==delivered) return false;
    const parsed=courierReply.safeParse(tracking);
    const now=new Date().toISOString();
    const parcel=mine.tracking ? {...mine.tracking,deliveredAt:now} : parsed.data;
    if (!parcel) return false;
    const parcels:NonNullable<Order["parcels"]>={...order.parcels,[`seller_${sellerId}`]:parcel};
    const all=shipments(order).every(g=>parcels[g.mode]);
    const primary=parcels.local ?? parcels.third_party ?? parcel;
    const result=await db.from("orders").update({
      status:"processing", metadata:{...row.metadata,parcels},
      shipping_carrier:primary.carrier,tracking_number:primary.tracking,
      shipped_at:all ? order.shippedAt ?? now : null, fulfillment_status:"partially_fulfilled"
    }).eq("id",id).eq("updated_at",row.updated_at).eq("status",row.status)
      .eq("payment_status",row.payment_status).select("id").maybeSingle();
    return !result.error && !!result.data;
  },

  /**
   * Lightweight admin dashboard stats — revenue per currency, order counts
   * by status, and the top-selling products by units, all computed in JS
   * over the most recent orders rather than a SQL aggregate (this store's
   * order volume is small enough that this is simpler and fast enough; a
   * proper GROUP BY becomes worth it once order counts are in the
   * thousands).
   */
  async adminStats(): Promise<{
    revenueByCurrency: Array<{ currency: string; amountMinor: number }>;
    ordersByStatus: Array<{ status: string; count: number }>;
    paidOrderCount: number;
    bestSellers: Array<{ productName: string; quantity: number }>;
  }> {
    const { data, error } = await createSupabaseAdminClient()
      .from("orders")
      .select("status, payment_status, total_minor, currency, order_items(product_name_snapshot, quantity)")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) throw new Error(error.message);
    const rows = data ?? [];

    const revenueByCurrencyMap = new Map<string, number>();
    const statusCounts = new Map<string, number>();
    const sellerCounts = new Map<string, number>();
    let paidOrderCount = 0;

    for (const row of rows as Raw[]) {
      statusCounts.set(row.status, (statusCounts.get(row.status) ?? 0) + 1);
      if (row.payment_status === "paid") {
        paidOrderCount += 1;
        revenueByCurrencyMap.set(row.currency, (revenueByCurrencyMap.get(row.currency) ?? 0) + row.total_minor);
        for (const item of (row.order_items ?? []) as Raw[]) {
          sellerCounts.set(item.product_name_snapshot, (sellerCounts.get(item.product_name_snapshot) ?? 0) + item.quantity);
        }
      }
    }

    return {
      revenueByCurrency: Array.from(revenueByCurrencyMap, ([currency, amountMinor]) => ({ currency, amountMinor })),
      ordersByStatus: Array.from(statusCounts, ([status, count]) => ({ status, count })),
      paidOrderCount,
      bestSellers: Array.from(sellerCounts, ([productName, quantity]) => ({ productName, quantity })).sort((a, b) => b.quantity - a.quantity).slice(0, 5),
    };
  },

  async adminList(): Promise<Order[]> {
    const { data, error } = await createSupabaseAdminClient().from("orders").select(select).order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapOrder);
  },
  async createFromCart(input: z.infer<typeof checkoutSchema>, options: { adReferral?: string; idempotencyKey?: string; paymentMethod?: "jazzcash" | "safepay" | "cod" } = {}): Promise<Order> {
    const db = createSupabaseAdminClient();
    const cod = options.paymentMethod === "cod";
    if (!cod) throw new ValidationError("Only cash on delivery is available.");
    if (cod && process.env.COD_ENABLED !== "true") throw new ValidationError("COD is unavailable.");
    if (options.idempotencyKey) {
      const { data: existing } = await db.from("orders").select(select).eq("checkout_idempotency_key", options.idempotencyKey).maybeSingle();
      if (existing) {
        const order = mapOrder(existing);
        if ((order.paymentProvider === "cod") !== cod) throw new ValidationError("Use a new checkout session.");
        if (cod) {
          if (existing.metadata?.cart_id !== input.cartId || existing.customer_email !== input.customerEmail || existing.status === "cancelled")
            throw new ValidationError("Reload your cart before trying again.");
          if (order.apna?.state==="preparing" || order.hhc?.state==="preparing") throw new ValidationError("Checkout in progress. Check your orders before retrying.");
          if (!order.userId && (await CartService.getCurrentCart())?.id === input.cartId) order.guestAccessToken = await OrderAccessService.issue(order.id);
          return order;
        }
        if (!order.userId) order.guestAccessToken = await OrderAccessService.issue(order.id);
        return order;
      }
    }
    const cart = await CartService.getOrCreateCart();
    if (!cart.items.length) throw new ValidationError("Your cart is empty.");

    // Resolve ownership from the published catalogue, never from checkout input.
    const productIds = [...new Set(cart.items.map(item=>item.productId))];
    const catalog = await db.from("products").select("id,seller_id,product_type,metadata,product_variants(id,sku),sellers(status,seller_expires_at)")
      .in("id",productIds).eq("status","published").is("metadata->>supplier_out",null);
    if (catalog.error || catalog.data.length !== productIds.length)
      throw new ValidationError("An item is no longer available. Refresh your cart.");
    const sellerProducts:Record<string,string> = {};
    const localVariants:string[] = [];
    const apnaLinks:ApnaLinks={};
    const markaz=new Map<string,string>();
    const links:Record<string,Mapping>={};
    let bulky=false;
    for (const item of cart.items) {
      const product: Raw | undefined = catalog.data.find(p=>p.id===item.productId);
      if (!product || product.product_type!==item.productType || (product.seller_id && (product.sellers?.status!=="active" || expired(product.sellers.seller_expires_at))))
        throw new ValidationError("An item is unavailable. Refresh your cart.");
      if (!["book","physical"].includes(item.productType)) continue;
      if (product.seller_id) sellerProducts[product.id]=product.seller_id;
      else if (product.metadata?.fulfillment_mode==="local") localVariants.push(item.variantId);
      else if(product.metadata?.fulfillment_mode==="apna"){
        const sku=product.product_variants.find((v:Raw)=>v.id===item.variantId)?.sku;
        const source=product.metadata.apna;
        const link=source?.skus?.[sku];
        if(!link || link.product_id!==source.id || sku!==apnaSku(link))
          throw new ValidationError("ApnaDropship product changed. Refresh the cart.");
        apnaLinks[item.variantId]={product_id:link.product_id,variant_id:link.variant_id};
      }
      else if(product.metadata?.fulfillment_mode==="markaz"){
        const sku=product.product_variants.find((v:Raw)=>v.id===item.variantId)?.sku;
        if(!sku||!product.metadata.markaz?.skus?.includes(sku))throw new ValidationError("Markaz option changed. Refresh the cart.");
        markaz.set(item.variantId,sku);
      }
      else if(product.metadata?.fulfillment_mode==="hhc"){
        const variant=product.product_variants.find((v:Raw)=>v.id===item.variantId);
        const source=product.metadata.hhc;
        const link=source?.skus?.[variant?.sku];
        if(!link || !Number.isSafeInteger(link.product_id) || link.product_id!==source.id ||
           variant.sku!=="HHC-"+source.id+"-"+(link.variation_id??0))
          throw new ValidationError("HHC product changed. Refresh the cart.");
        links[item.variantId]={product_id:link.product_id,variation_id:link.variation_id};
        bulky ||= source.bulky===true;
      }
    }
    const shopkeeperItems = cart.items.filter((item) => item.productSlug === SHOPKEEPER_QR_PRODUCT_SLUG);
    const hasShopkeeperQr = shopkeeperItems.length > 0;
    const userId = await currentUserId();
    if (hasShopkeeperQr) {
      if (!userId) throw new ValidationError("Sign in before purchasing the shopkeeper QR service so access can be linked to your account.");
      if (cart.items.length !== 1 || shopkeeperItems[0]?.quantity !== 1) {
        throw new ValidationError("The Shopkeeper Dynamic JazzCash QR service must be purchased separately from other Store items.");
      }
    }
    const paymentMethod = options.paymentMethod ?? "jazzcash";
    if (cod) {
      const address = input.shippingAddress;
      if (cart.id !== input.cartId || !canCollect(cart.subtotal.currency, cart.items) || address?.country !== "PK" ||
          !pakistaniMobile(address.phone) || !address.line1.trim() || !address.city.trim() || !address.fullName.trim())
        throw new ValidationError("Use a Pakistani delivery address and mobile number for physical items only.");
      if (input.couponCode) throw new ValidationError("Coupon codes are unavailable for cash on delivery.");
    }
    const settings = paymentMethod === "safepay" ? await getPlatformSettings() : null;
    const cardFeeMinor = paymentMethod === "safepay" ? cardProcessingFeeMinor(cart.subtotal.currency, settings?.exchangeRate.usdToPkr ?? 0) : 0;
    const basketDiscount = studyBasketDiscountMinor(cart.items, cart.subtotal.amountMinor);
    const couponDiscount = input.couponCode ? (await PromotionService.validateCoupon(input.couponCode, cart.subtotal.amountMinor, cart.subtotal.currency)).discountMinor : 0;
    const discount = Math.min(cart.subtotal.amountMinor, basketDiscount + couponDiscount);
    const hasShipping = cart.items.some((item) => ["physical", "book"].includes(item.productType));
    if (hasShipping && !input.shippingAddress) throw new ValidationError("A shipping address is required for physical products.");
    // Shared with the checkout page/API so what the customer is shown/charged before paying is
    // exactly what the order is created with — this used to be a second, separately-maintained
    // copy of the same "single highest, never summed" math (see computeShippingMinor's comment).
    const shipping = computeShippingMinor(cart.items, input.shippingAddress?.city);
    const totalMinor = Math.max(0, cart.subtotal.amountMinor - discount + shipping + cardFeeMinor);
    if (cod && totalMinor <= 0) throw new ValidationError("COD requires a positive total.");
    const hhcVariants=Object.keys(links);
    const apnaVariants=Object.keys(apnaLinks);
    if(apnaVariants.length && hhcVariants.length)
      throw new ValidationError("Please check out HHC and ApnaDropship items separately. Each requires separate approval.");
    if(apnaVariants.length && !process.env.APNADROPSHIP_API_KEY?.trim())
      throw new ValidationError("ApnaDropship delivery is temporarily unavailable.");
    const orderNumber = `IL-${new Date().getFullYear()}-${randomInt(100000, 999999)}`;
    const { data: row, error } = await db.from("orders").insert({ order_number: orderNumber, user_id: userId ?? null, status: "pending", payment_status: "pending", fulfillment_status: "unfulfilled", subtotal_minor: cart.subtotal.amountMinor, discount_minor: discount, shipping_minor: shipping, tax_minor: 0, total_minor: totalMinor, currency: cart.subtotal.currency, coupon_code: input.couponCode?.toUpperCase() ?? null, customer_email: input.customerEmail, customer_phone: input.customerPhone ?? null, customer_note: input.customerNote, checkout_idempotency_key: options.idempotencyKey ?? null, metadata: { local_variants: localVariants, ...(apnaVariants.length?{apna_variants:apnaVariants,apna:{state:"preparing",ref:orderNumber}}:{}), ...(markaz.size?{markaz_skus:[...markaz.values()]}:{}), ...(hhcVariants.length ? {hhc_variants:hhcVariants,hhc:{state:"preparing"}} : {}), ...(cod ? { payment_method: "cod", cart_id: cart.id } : {}), ...(options.adReferral ? { ad_referral: options.adReferral } : {}), ...(cardFeeMinor > 0 ? { card_processing_fee_minor: cardFeeMinor } : {}) } }).select("id").single();
    if (error || !row) throw new Error(error?.message ?? "Order could not be created.");
    let completed:Order;

    try {
      const source = cart.items.map((item) => ({ order_id: row.id, product_id: item.productId, variant_id: item.variantId, product_name_snapshot: item.productTitle, variant_name_snapshot: item.variantName, product_type_snapshot: item.productType, sku_snapshot: apnaLinks[item.variantId] ? apnaSku(apnaLinks[item.variantId]!) : markaz.get(item.variantId) ?? null, provider_price_id: item.providerPriceId ?? null, unit_price_snapshot_minor: item.unitPrice.amountMinor, quantity: item.quantity, line_total_minor: item.unitPrice.amountMinor * item.quantity }));
      const { error: itemError } = await db.from("order_items").insert(source);
      if (itemError) throw new Error(itemError.message);
      for (const [type, address] of [["shipping", input.shippingAddress], ["billing", input.billingAddress ?? input.shippingAddress]] as const) if (address) { const { error: addressError } = await db.from("order_addresses").insert({ order_id: row.id, address_type: type, full_name: address.fullName, phone: address.phone, line1: address.line1, line2: address.line2, city: address.city, state: address.state, postal_code: address.postalCode, country: address.country }); if (addressError) throw new Error(addressError.message); }
      await InventoryService.reserveForOrder(row.id);
      if (input.couponCode) await PromotionService.reserveCouponForOrder(row.id, input.couponCode);
      const { data: full, error: readError } = await db.from("orders").select(select).eq("id", row.id).single();
      if (readError || !full) throw new Error(readError?.message ?? "Order could not be loaded.");
      const order = mapOrder(full);
      if (!userId) order.guestAccessToken = await OrderAccessService.issue(row.id);

      if (cod && !hhcVariants.length && !apnaVariants.length) await InventoryService.commitForOrder(row.id);
      const sellerIds=[...new Set(Object.values(sellerProducts))];
      if (sellerIds.length || hhcVariants.length) {
        const sellerLines=Object.fromEntries(order.items.flatMap(i=>
          i.productId && sellerProducts[i.productId] ? [[i.id,sellerProducts[i.productId]!]] : []));
        order.sellerLines=sellerLines;
        if (hhcVariants.length) {
          if(!parcel(order,links)) throw new ValidationError("HHC items could not be matched.");
          order.hhc={state:"preparing",ref:reference(row.id)};
        }
        const ready=await db.from("orders").update({metadata:{...full.metadata,...(order.hhc?{hhc:order.hhc}:{}),seller_ids:sellerIds,seller_lines:sellerLines}})
          .eq("id",row.id).eq("updated_at",full.updated_at).select("id").single();
        if (ready.error) throw new ValidationError("Unable to assign deliveries.");
      }
      if (apnaVariants.length) apnaItems(order,apnaLinks);
      if (hhcVariants.length || apnaVariants.length) {
        await InventoryService.commitForOrder(row.id);
        // Two tabs may submit the same cart with different checkout keys.
        // Only the request that consumed these exact cart rows can book it.
        const taken=await db.from("cart_items").delete().eq("cart_id",cart.id)
          .in("id",cart.items.map(i=>i.id)).select("id");
        if (taken.error || taken.data.length!==cart.items.length)
          throw new ValidationError("Cart changed or already checked out. Check your orders.");
      } else await CartService.clear(cart.id);
      completed=order;
    } catch (cause) {
      if (cod) await InventoryService.refundForOrder(row.id);
      await InventoryService.releaseForOrder(row.id).catch(() => undefined);
      await PromotionService.releaseCouponForOrder(row.id).catch(() => undefined);
      await db.from("orders").delete().eq("id", row.id);
      throw cause;
    }
    // Make confirmation possible only after inventory and the single-use cart claim succeed.
    // Never compensate a lost acknowledgement of this write by deleting a confirmable order.
    if(completed.hhc){
      const pending={...completed.hhc,state:"awaiting_admin" as const};
      const current=await db.from("orders").select("metadata,updated_at").eq("id",row.id).single();
      if(!current.data)throw new ValidationError("Check your order before retrying.");
      const saved=await db.from("orders").update({metadata:{...current.data.metadata,hhc:pending,hhc_source:{links,bulky}}})
        .eq("id",row.id).eq("updated_at",current.data.updated_at).eq("status","pending")
        .eq("metadata->hhc->>state","preparing").select("id").single();
      if(saved.error)throw new ValidationError("Check your order before retrying.");
      completed.hhc=pending;
    }
    if(completed.apna){
      const pending={state:"awaiting_admin" as const,ref:"ILM-"+row.id};
      const current=await db.from("orders").select("metadata,updated_at").eq("id",row.id).single();
      if(!current.data)throw new ValidationError("Check your order before retrying.");
      const saved=await db.from("orders").update({metadata:{...current.data.metadata,apna:pending,apna_links:apnaLinks}})
        .eq("id",row.id).eq("updated_at",current.data.updated_at).eq("status","pending")
        .eq("metadata->apna->>state","preparing").select("id").single();
      if(saved.error)throw new ValidationError("Check your order before retrying.");
      completed.apna=pending;
    }
    return completed;
  },
  async getById(orderId: string): Promise<Order> {
    const { data, error } = await (await createSupabaseServerClient()).from("orders").select(select).eq("id", orderId).single();
    if (error || !data) throw new NotFoundError("Order not found.");
    return mapOrder(data);
  },
  async getByIdAdmin(orderId: string): Promise<Order> {
    const { data, error } = await createSupabaseAdminClient().from("orders").select(select).eq("id", orderId).single();
    if (error || !data) throw new NotFoundError("Order not found.");
    return mapOrder(data);
  },
  async getForCurrentViewer(orderId: string): Promise<Order> {
    const userId = await currentUserId();
    if (userId) {
      const { data, error } = await (await createSupabaseServerClient()).from("orders").select(select).eq("id", orderId).eq("user_id", userId).single();
      if (data) return mapOrder(data);
      if (error && error.code !== "PGRST116") throw new Error(error.message);
    }
    const token = await OrderAccessService.getTokenFromCookie(orderId);
    if (!await OrderAccessService.verify(orderId, token)) throw new NotFoundError("Order not found.");
    const { data, error } = await createSupabaseAdminClient().from("orders").select(select).eq("id", orderId).single();
    if (error || !data) throw new NotFoundError("Order not found.");
    return mapOrder(data);
  },
  async saveCheckoutSession(orderId: string, session: { providerCheckoutId: string; checkoutUrl?: string }): Promise<void> {
    const { error } = await createSupabaseAdminClient().from("orders").update({ checkout_provider_id: session.providerCheckoutId, checkout_url: session.checkoutUrl ?? null }).eq("id", orderId);
    if (error) throw new Error(error.message);
  },
  async getAdReferral(orderId: string): Promise<string | undefined> {
    const { data, error } = await createSupabaseAdminClient().from("orders").select("metadata").eq("id", orderId).single();
    if (error || !data) throw new NotFoundError("Order not found.");
    const referral = (data.metadata as { ad_referral?: unknown } | null)?.ad_referral;
    return typeof referral === "string" && referral.length > 0 ? referral : undefined;
  },
  async markPaymentFailed(orderId: string): Promise<void> {
    const { error } = await createSupabaseAdminClient().from("orders").update({ payment_status: "failed" }).eq("id", orderId).neq("payment_status", "paid");
    if (error) throw new Error(error.message);
    await InventoryService.releaseForOrder(orderId);
    await PromotionService.releaseCouponForOrder(orderId);
  },
  async listForUser(userId: string): Promise<Order[]> {
    const { data, error } = await (await createSupabaseServerClient()).from("orders").select(select).eq("user_id", userId).order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapOrder);
  },
  /**
   * Maps order_items -> digital_entitlements ids for a single order, scoped
   * to `userId` so callers can never enumerate another user's entitlements.
   * Uses the service-role client only to read `digital_entitlements`
   * (no client-readable RLS policy for arbitrary order lookups), but the
   * user_id filter below keeps this safe — see StorageService for the
   * re-check performed at actual download time.
   */
  async getEntitlementsForOrder(orderId: string, userId?: string): Promise<Array<{ orderItemId: string; entitlementId: string }>> {
    if (!userId && !await OrderAccessService.verify(orderId, await OrderAccessService.getTokenFromCookie(orderId))) return [];
    let query = createSupabaseAdminClient().from("digital_entitlements").select("id, order_item_id").eq("order_id", orderId);
    if (userId) query = query.eq("user_id", userId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []).map((row: Raw) => ({ orderItemId: row.order_item_id, entitlementId: row.id }));
  },
  async markFulfilled(orderId: string): Promise<Order> {
    const { data, error } = await createSupabaseAdminClient().from("orders").update({ status: "fulfilled", fulfillment_status: "fulfilled" }).eq("id", orderId).select(select).single();
    if (error || !data) throw new NotFoundError("Order not found.");
    return mapOrder(data);
  },
  async updateFulfillment(orderId: string, input: z.infer<typeof fulfillmentUpdateSchema>): Promise<Order> {
    const db = createSupabaseAdminClient();
    const { data: current, error: readError } = await db.from("orders").select("payment_status, shipped_at, delivered_at, shipping_carrier, tracking_number, customer_email, order_number").eq("id", orderId).single();
    if (readError || !current) throw new NotFoundError("Order not found.");
    if (current.payment_status !== "paid") throw new ValidationError("Only paid orders can be fulfilled.");
    const now = new Date().toISOString();
    const { data, error } = await db.from("orders").update({ fulfillment_status: input.fulfillmentStatus, status: input.fulfillmentStatus === "fulfilled" ? "fulfilled" : "processing", shipping_carrier: input.shippingCarrier ?? current.shipping_carrier, tracking_number: input.trackingNumber ?? current.tracking_number, shipped_at: input.fulfillmentStatus !== "unfulfilled" ? current.shipped_at ?? now : null, delivered_at: input.delivered ? now : null }).eq("id", orderId).select(select).single();
    if (error || !data) throw new Error(error?.message ?? "Fulfillment could not be updated.");
    // Fire the customer email only on the actual shipped/delivered
    // transition, not on every fulfillment PATCH (e.g. editing the
    // tracking number after it's already shipped shouldn't re-notify).
    const justDelivered = input.delivered && !current.delivered_at;
    const justShipped = !justDelivered && input.fulfillmentStatus !== "unfulfilled" && !current.shipped_at;
    if (justDelivered || justShipped) {
      await EmailService.sendShipmentUpdate(current.customer_email, { orderNumber: current.order_number, carrier: input.shippingCarrier, trackingNumber: input.trackingNumber, delivered: Boolean(justDelivered) });
    }
    return mapOrder(data);
  },
  async cancel(orderId: string, _reason?: string): Promise<Order> {
    void _reason;
    // A bare status flip here would strand a paid order: no refund is
    // issued, and (before this guard) nothing stopped it. The
    // customer-facing cancel route already carried this check; the admin
    // one didn't — enforce it here so every caller of cancel() gets it.
    // A paid order that genuinely needs cancelling goes through
    // ReturnRequestService -> OrderCompletionService.markRefunded instead,
    // which releases inventory/coupon correctly and records the refund.
    const { data: current } = await createSupabaseAdminClient().from("orders").select("payment_status,metadata").eq("id", orderId).maybeSingle();
    if (!current) throw new NotFoundError("Order not found.");
    if (current.payment_status === "paid") throw new ValidationError("This order is already paid — cancel it via a refund (return request) instead of a bare status change.");
    if (current.metadata?.payment_method === "cod") {
      const { data, error } = await createSupabaseAdminClient().from("orders").update({status:"cancelled"})
        .eq("id",orderId).eq("payment_status","pending").in("status",["pending","cancelled"]).is("shipped_at",null).select(select).maybeSingle();
      if (error || !data) throw new ValidationError("This order is already being dispatched.");
      await InventoryService.refundForOrder(orderId);
      return mapOrder(data);
    }
    await InventoryService.releaseForOrder(orderId);
    await PromotionService.releaseCouponForOrder(orderId);
    const { data, error } = await createSupabaseAdminClient().from("orders").update({ status: "cancelled" }).eq("id", orderId).in("status", ["pending", "processing"]).select(select).single();
    if (error || !data) throw new NotFoundError("Order cannot be cancelled.");
    return mapOrder(data);
  },
};
