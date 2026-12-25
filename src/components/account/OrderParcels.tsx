import type { Order } from "@/types/domain";
import { shipments } from "@/lib/dispatch";
import { formatMoney } from "@/lib/pricing";

export function OrderParcels({order}:{order:Order}) {
  const groups=shipments(order);
  const split=groups.length>1;
  return <>{groups.map(({mode,items,due},index)=>{
    const parcel=order.parcels?.[mode];
    if (!parcel && !split) return null;
    return <div key={mode} className="mt-2 break-words rounded-xl bg-slate-50 p-3 text-sm">
      <strong>Parcel {index+1} · {mode==="local"?"Shop":mode==="third_party"?"Partner":"Seller"}</strong>
      {split && <p>{items.map(i=>i.productName+" × "+i.quantity).join(", ")}</p>}
      {order.paymentProvider==="cod" && split && <p>COD share · {formatMoney({amountMinor:due,currency:order.total.currency})}</p>}
      {parcel && <p>{parcel.carrier} · {parcel.tracking} {parcel.deliveredAt && "· Delivered"}</p>}
    </div>;
  })}</>;
}
