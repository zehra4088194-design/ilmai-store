import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth/seller-page";
import { OrderService } from "@/services/OrderService";
import { formatMoney } from "@/lib/pricing";

async function save(data: FormData) {
  "use server";
  const {sellerId}=await requireSeller(true);
  const ok=await OrderService.dispatchSellerParcel(sellerId,String(data.get("id")),
    {carrier:data.get("carrier"),tracking:data.get("tracking")},data.get("action")==="deliver");
  revalidatePath("/seller/orders");
  redirect(ok ? "/seller/orders?saved=1" : "/seller/orders?retry=1");
}

export default async function Deliveries({searchParams}:{searchParams:Promise<{retry?:string;saved?:string}>}) {
  const {sellerId}=await requireSeller(true);
  const orders=await OrderService.sellerDeliveries(sellerId);
  const query=await searchParams;
  return <main className="mx-auto max-w-4xl space-y-5 p-6 lg:p-10">
    <h1 className="display-font text-4xl">Your deliveries</h1>
    <p>Arrange your own courier. Collect only the amount shown for your parcel. Admin confirms final payment.</p>
    {query.retry && <p role="alert" className="text-red-700">Could not save. Check the latest tracking and try again.</p>}
    {query.saved && <p role="status" className="text-teal-700">Delivery updated.</p>}
    {!orders.length && <p className="rounded-2xl bg-white p-6">No open deliveries.</p>}
    {orders.map(({id,orderNumber,address:a,lines,due,tracking})=>
      <section key={id} className="space-y-4 rounded-2xl border bg-white p-6">
        <div className="flex flex-wrap justify-between gap-3 font-bold">
          <h2>{orderNumber}</h2><span className="text-teal-800">Collect {formatMoney(due)}</span>
        </div>
        <ul>{lines.map((l,i)=><li key={i}>{l.title} · {l.variant} × {l.quantity}</li>)}</ul>
        {!tracking?.deliveredAt && <address className="rounded-xl bg-slate-50 p-4 not-italic">
          <strong>{a.fullName} · {a.phone}</strong><br/>{[a.line1,a.line2,a.city,a.state,a.postalCode,a.country].filter(Boolean).join(", ")}
        </address>}
        {tracking && <p className="break-words">{tracking.carrier} · {tracking.tracking}</p>}
        {tracking?.deliveredAt ? <p className="font-bold text-teal-800">Delivered · Awaiting admin settlement</p> :
          <form action={save} className="flex flex-wrap gap-3">
            <input type="hidden" name="id" value={id}/>
            {!tracking && <>
              <input className="store-input flex-1" name="carrier" aria-label="Courier" placeholder="Courier" required maxLength={100}/>
              <input className="store-input flex-1" name="tracking" aria-label="Tracking number" placeholder="Tracking number" required maxLength={100}/>
            </>}
            <button name="action" value={tracking?"deliver":"ship"} className="rounded-xl bg-teal-700 px-5 py-3 font-bold text-white">
              {tracking?"Mark parcel delivered":"Save tracking"}
            </button>
          </form>}
      </section>)}
  </main>;
}
