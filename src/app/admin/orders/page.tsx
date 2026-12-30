import { shipments } from "@/lib/dispatch";
import {flashipConfig} from "@/lib/flaship";
import {ApnaBooking} from "@/components/admin/ApnaBooking";
import {HhcBooking} from "@/components/admin/HhcBooking";
import { Dispatch } from "@/components/admin/Dispatch";
import { OrderService } from "@/services/OrderService";
import { ManualPaymentService } from "@/services/ManualPaymentService";
import { MarkPaidButton } from "@/components/admin/MarkPaidButton";
import { RejectPaymentButton } from "@/components/admin/RejectPaymentButton";
import { FulfillmentButton } from "@/components/admin/FulfillmentButton";
import { CancelOrderButton } from "@/components/admin/CancelOrderButton";
import { formatMoney } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage({searchParams}:{searchParams:Promise<{id?:string}>}) {
  const {id}=await searchParams;
  const orders = id && /^[0-9a-f-]{36}$/i.test(id) ? [await OrderService.getByIdAdmin(id)] : await OrderService.adminList();
  const claims = await ManualPaymentService.adminClaims(orders.map((order) => order.id));
  return <main className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-10">
    <p className="text-xs font-bold uppercase tracking-[.2em] text-[#0F766E]">Fulfillment desk</p>
    <h1 className="display-font mt-2 text-5xl">Orders</h1>
    <div className="mt-8 grid gap-4">
      {orders.map((order) => {
        const groups = shipments(order).map(g=>({mode:g.mode,due:g.due,parcel:order.parcels?.[g.mode],lines:g.items.map(i=>(g.mode==="markaz"?i.sku+" · ":"")+i.productName+" · "+(i.variantName??"")+" × "+i.quantity)}));
        const legacy = order.trackingNumber && !Object.keys(order.parcels??{}).length;
        const claim = claims.get(order.id);
        const isManualPending = order.paymentProvider === "jazzcash" && order.paymentStatus === "pending";
        return <article key={order.id} id={`order-${order.id}`} className="scroll-mt-6 rounded-[20px] border bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="font-bold">{order.orderNumber}</h2><p className="mt-1 text-sm text-[#64748B]">{order.customerEmail} · {new Date(order.createdAt).toLocaleDateString()}</p></div>
            <div className="flex flex-wrap items-center justify-end gap-2 text-xs font-bold">
              <span className="rounded-full bg-[#DCFCE7] px-3 py-2">payment: {order.paymentStatus}{order.paymentProvider === "jazzcash" ? " (JazzCash)" : order.paymentProvider === "cod" ? " (COD)" : ""}</span>
              <span className="rounded-full bg-[#FFF3E8] px-3 py-2">fulfillment: {order.fulfillmentStatus}</span>
              {isManualPending && <MarkPaidButton orderId={order.id} />}
              {isManualPending && <RejectPaymentButton orderId={order.id} />}
              {order.paymentStatus === "paid" && order.items.some((item) => ["physical", "book"].includes(item.productType)) && order.fulfillmentStatus !== "fulfilled" && !order.bookingPending && (!Object.keys(order.parcels??{}).length || groups.every(g=>g.parcel)) && <FulfillmentButton orderId={order.id} />}
              {order.paymentStatus === "pending" && (order.status === "pending" || (order.status === "processing" && order.paymentProvider !== "cod")) && <CancelOrderButton orderId={order.id} />}
            </div>
          </div>
          {order.status!=="cancelled" && order.apna && <ApnaBooking id={order.id} booking={order.apna}/>}
          {order.status!=="cancelled" && order.hhc && <HhcBooking id={order.id} booking={order.hhc}/>}
          {order.shippingAddress && <details className="mt-4 text-sm"><summary className="cursor-pointer font-semibold">Delivery details</summary><p>{[order.shippingAddress.fullName, order.shippingAddress.phone, order.shippingAddress.line1, order.shippingAddress.line2, order.shippingAddress.city, order.shippingAddress.postalCode].filter(Boolean).join(" · ")}</p></details>}
          {["pending","processing"].includes(order.status) && order.shippingAddress && (!order.apna||order.apna.state==="booked") && order.hhc?.state!=="awaiting_admin" && groups.length>0 && !legacy && (order.paymentProvider==="cod" || order.paymentStatus==="paid") &&
            <Dispatch id={order.id} groups={groups} currency={order.total.currency} cod={order.paymentProvider==="cod"} processing={order.status==="processing"} pending={Boolean(order.bookingPending)} online={process.env.FLASHIP_ENABLED==="true" && flashipConfig.safeParse(process.env).success}/>}
          {claim && <div className="mt-4 rounded-2xl bg-[#F1F5F9] px-4 py-3 text-sm"><span className="font-bold">JazzCash claim:</span> {claim.status}{claim.transactionReference ? ` · transaction ${claim.transactionReference}` : " · proof not submitted"}{claim.customerNote ? ` · ${claim.customerNote}` : ""}{claim.proofStorageKey && <a className="ml-3 font-bold text-[#0F766E]" href={`/api/admin/orders/${order.id}/manual-payment/proof`} target="_blank" rel="noreferrer">View proof</a>}</div>}
          <div className="mt-5 border-t pt-4 text-sm">{order.items.map((item) => <div className="flex justify-between py-1" key={item.id}><span>{item.sku && order.markazSkus?.includes(item.sku) && "Markaz · "+item.sku+" · "}{item.productName} × {item.quantity}</span><span>{formatMoney(item.lineTotal)}</span></div>)}{order.shipping.amountMinor > 0 && <div className="flex justify-between py-1 text-[#64748B]"><span>Delivery</span><span>{formatMoney(order.shipping)}</span></div>}<div className="mt-3 flex justify-between border-t pt-3 font-bold"><span>Total</span><span>{formatMoney(order.total)}</span></div></div>
        </article>;
      })}
      {!orders.length && <p className="rounded-3xl border bg-white p-10 text-center text-[#64748B]">No orders yet.</p>}
    </div>
  </main>;
}
