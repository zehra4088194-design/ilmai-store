import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderService } from "@/services/OrderService";
import { formatMoney } from "@/lib/pricing";
import { StoreHeader } from "@/components/store/store-header";

export const metadata = {title:"Order receipt | IlmAI Store", robots:{index:false,follow:false}};
export const dynamic="force-dynamic";
export default async function Receipt({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  const order=await OrderService.getForCurrentViewer(id).catch(()=>null);
  if(!order || order.paymentProvider!=="cod") notFound();
  const due=order.paymentStatus==="pending" && order.status!=="cancelled";
  return <main className="store-shell"><StoreHeader/>
    <section className="mx-auto my-12 max-w-lg rounded-3xl border bg-white p-8 shadow-sm">
      <p className="text-sm font-bold text-blue-700">{order.orderNumber}</p>
      <h1 className="my-4 text-3xl font-bold">{order.status==="pending"?"Order received":order.status}</h1>
      {order.items.map(item=><div key={item.id} className="flex justify-between gap-4 border-b py-3"><span>{item.productName} × {item.quantity}</span>{formatMoney(item.lineTotal)}</div>)}
      <p className="mt-5">Delivery · {formatMoney(order.shipping)}</p>
      {order.discount.amountMinor>0 && <p>Discount · −{formatMoney(order.discount)}</p>}
      <p className="my-4 text-xl font-bold">{due?"Pay on delivery":"Order total"} · {formatMoney(order.total)}</p>
      {Object.entries(order.parcels??{}).map(([mode,parcel])=><p key={mode} className="mt-2 break-words text-sm">{mode==="local"?"Shop":"Partner"} · {parcel.carrier} · {parcel.tracking}</p>)}
      {!Object.keys(order.parcels??{}).length && order.trackingNumber && <p>{order.shippingCarrier} · {order.trackingNumber}</p>}
      <Link className="gold-btn mt-6 px-5 py-3" href="/store">Continue shopping</Link>
    </section></main>;
}
