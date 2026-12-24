import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/admin";
import { AuthenticationError, NotFoundError } from "@/lib/errors";
import { OrderService } from "@/services/OrderService";
import { ReturnRequestService } from "@/services/ReturnRequestService";
import type { OrderItem } from "@/types/domain";
import { DownloadButton } from "./download-button";
import { OrderActions } from "./order-actions";
import { OrderTimeline } from "@/components/account/OrderTimeline";
import { formatMoney } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const DIGITAL_TYPES = new Set(["digital", "course", "notes", "test_series"]);
const money = formatMoney;

function AddressBlock({ label, address }: { label: string; address?: { fullName: string; phone: string; line1: string; line2?: string; city: string; state?: string; postalCode?: string; country: string } }) {
  if (!address) return null;
  return (
    <div className="rounded-2xl border bg-white p-5">
      <p className="text-xs font-bold uppercase tracking-widest text-[#0F766E]">{label}</p>
      <p className="mt-2 text-sm font-bold text-[#0B1D3A]">{address.fullName}</p>
      <p className="mt-1 text-sm leading-6 text-[#64748B]">
        {address.line1}
        {address.line2 ? `, ${address.line2}` : ""}
        <br />
        {address.city}
        {address.state ? `, ${address.state}` : ""} {address.postalCode ?? ""}
        <br />
        {address.country}
        <br />
        {address.phone}
      </p>
    </div>
  );
}

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let userId: string;
  try {
    ({ userId } = await requireUser());
  } catch (err) {
    if (err instanceof AuthenticationError) redirect(`/login?redirect=/orders/${id}`);
    throw err;
  }

  let order;
  try {
    order = await OrderService.getById(id);
  } catch (err) {
    if (err instanceof NotFoundError) return <OrderNotFound />;
    throw err;
  }

  if (order.userId !== userId) return <OrderNotFound />;

  const entitlements = order.paymentStatus === "paid" ? await OrderService.getEntitlementsForOrder(order.id, userId) : [];
  const entitlementByItem = new Map(entitlements.map((e) => [e.orderItemId, e.entitlementId]));
  const returnRequest = order.paymentStatus === "paid" ? await ReturnRequestService.getForOrder(order.id) : null;
  const canCancel = (order.paymentProvider !== "cod" || order.status === "pending") && order.paymentStatus === "pending" && ["pending", "processing"].includes(order.status);
  const canRequestReturn = order.paymentStatus === "paid" && !returnRequest;

  return (
    <main className="min-h-screen bg-[#F1F5F9] px-5 py-14 text-[#0B1D3A]">
      <div className="mx-auto max-w-4xl">
        <Link href="/account" className="text-sm font-bold text-[#0F766E]">
          ← Back to your orders
        </Link>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#0F766E]">Order {order.orderNumber}</p>
            <h1 className="display-font mt-2 text-4xl leading-tight sm:text-5xl">Order details.</h1>
            <p className="mt-2 text-sm text-[#64748B]">
              Placed {new Date(order.createdAt).toLocaleDateString("en-PK", { year: "numeric", month: "short", day: "numeric" })}
            </p>
          </div>
          <span className="rounded-full bg-white px-4 py-2 text-xs font-bold uppercase tracking-widest text-[#0F766E]">
            {order.status}
          </span>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <div className="rounded-[2rem] border bg-white p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-widest text-[#0F766E]">Items</p>
            <div className="mt-4 grid gap-4">
              {order.items.map((item: OrderItem) => {
                const entitlementId = entitlementByItem.get(item.id);
                const canDownload = DIGITAL_TYPES.has(item.productType) && order.paymentStatus === "paid" && entitlementId;
                return (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1F5F9] pb-4 last:border-0 last:pb-0">
                    <div>
                      <p className="font-bold text-[#0B1D3A]">{item.productName}</p>
                      <p className="mt-1 text-sm text-[#64748B]">
                        {item.variantName ? `${item.variantName} · ` : ""}Qty {item.quantity}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-sm font-bold text-[#0F766E]">{money(item.lineTotal)}</span>
                      {canDownload && <DownloadButton orderId={order.id} entitlementId={entitlementId!} />}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 grid gap-2 border-t border-[#F1F5F9] pt-6 text-sm">
              <div className="flex justify-between text-[#64748B]"><span>Subtotal</span><span>{money(order.subtotal)}</span></div>
              {order.discount.amountMinor > 0 && <div className="flex justify-between text-[#64748B]"><span>Discount</span><span>-{money(order.discount)}</span></div>}
              {order.shipping.amountMinor > 0 && <div className="flex justify-between text-[#64748B]"><span>Shipping</span><span>{money(order.shipping)}</span></div>}
              <div className="flex justify-between text-base font-bold text-[#0B1D3A]"><span>Total</span><span>{money(order.total)}</span></div>
            </div>
          </div>

          <div className="grid gap-4">
            <OrderTimeline order={order} />
            <div className="rounded-2xl border bg-white p-5">
              <p className="text-xs font-bold uppercase tracking-widest text-[#0F766E]">Status</p>
              <div className="mt-3 grid gap-2 text-sm">
                <div className="flex justify-between"><span className="text-[#64748B]">Payment</span><span className="font-semibold text-[#0B1D3A]">{order.paymentProvider === "cod" ? "Cash on delivery · " : ""}{order.paymentStatus}</span></div>
                <div className="flex justify-between"><span className="text-[#64748B]">Fulfillment</span><span className="font-semibold text-[#0B1D3A]">{order.fulfillmentStatus}</span></div>
                {Object.entries(order.parcels??{}).map(([mode,parcel])=><p key={mode} className="mt-2 break-words text-sm">{mode==="local"?"Shop":"Partner"} · {parcel.carrier} · {parcel.tracking}</p>)}
      {!Object.keys(order.parcels??{}).length && order.trackingNumber && <div className="flex justify-between"><span className="text-[#64748B]">Tracking</span><span className="font-semibold text-[#0B1D3A]">{order.trackingNumber}</span></div>}
              </div>
            </div>
            <AddressBlock label="Shipping address" address={order.shippingAddress} />
            <AddressBlock label="Billing address" address={order.billingAddress} />
            <OrderActions orderId={order.id} canCancel={canCancel} canRequestReturn={canRequestReturn} returnRequestStatus={returnRequest?.status} />
          </div>
        </div>
      </div>
    </main>
  );
}

function OrderNotFound() {
  return (
    <main className="min-h-screen bg-[#F1F5F9] px-5 py-14 text-[#0B1D3A]">
      <div className="mx-auto max-w-md rounded-[2rem] border bg-white p-10 text-center">
        <p className="display-font text-3xl">Order not found.</p>
        <p className="mt-3 text-sm leading-6 text-[#64748B]">We couldn&apos;t find that order on your account.</p>
        <Link href="/account" className="mt-6 inline-flex rounded-full bg-[#0B1D3A] px-5 py-3 text-sm font-bold text-white">
          Back to your orders
        </Link>
      </div>
    </main>
  );
}
