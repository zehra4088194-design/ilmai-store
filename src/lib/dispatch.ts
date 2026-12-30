import { z } from "zod";
import type {Order} from "@/types/domain";

const reference = z.string().trim().min(1).max(100);
export const dispatchRequest = z.discriminatedUnion("action", [
  z.object({action:z.literal("record"), mode:z.enum(["local","third_party","hhc","markaz","apna"]), tracking:reference, carrier:reference}),
  z.object({action:z.literal("book"), weightKg:z.number().positive().max(500)}),
  z.object({action:z.literal("collect"), receipt:reference}),
  z.object({action:z.literal("return"), reference})
]);
export const courierReply = z.object({tracking:reference,carrier:reference});

export function collectionMinor(isCod:boolean,total:number){
  if(!Number.isSafeInteger(total)||total<0) throw new Error("Invalid order total");
  return isCod?total:0;
}

export type ParcelMode = "apna" | "hhc" | "markaz" | "local" | "third_party" | `seller_${string}`;
export function shipments(order:Pick<Order,"items"|"apnaVariants"|"markazSkus"|"hhcVariants"|"localVariants"|"sellerLines"|"paymentProvider"|"total"|"shipping">) {
  const grouped = new Map<ParcelMode,Order["items"]>();
  for (const item of order.items) {
    if (!["physical","book"].includes(item.productType)) continue;
    const seller=order.sellerLines?.[item.id];
    const mode:ParcelMode=seller ? `seller_${seller}` :
      item.variantId && order.localVariants?.includes(item.variantId) ? "local" :
      item.variantId && order.apnaVariants?.includes(item.variantId) ? "apna" :
      item.variantId && order.hhcVariants?.includes(item.variantId) ? "hhc" :
      item.sku && order.markazSkus?.includes(item.sku) ? "markaz" : "third_party";
    const items=grouped.get(mode) ?? [];
    items.push(item);
    grouped.set(mode,items);
  }
  // Stable across database row ordering. Charge shipping only on the first parcel.
  const rank=(mode:ParcelMode)=>mode==="local"?0:mode==="third_party"?1:mode==="hhc"||mode==="apna"?2:mode==="markaz"?3:4;
  const modes=[...grouped.keys()].sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b));
  const total=collectionMinor(order.paymentProvider==="cod",order.total.amountMinor);
  const fee=Math.min(total,order.shipping.amountMinor);
  const sum=(items:Order["items"])=>items.reduce((n,item)=>n+item.lineTotal.amountMinor,0);
  const subtotal=Math.max(1,sum([...grouped.values()].flat()));
  let cumulative=0,allocated=0;
  return modes.map((mode,index)=>{
    const items=grouped.get(mode)!;
    cumulative+=sum(items);
    const target=index===modes.length-1 ? total :
      Math.min(total,fee+Math.round((total-fee)*cumulative/subtotal/100)*100);
    const due=target-allocated;
    allocated=target;
    return {mode,items,due};
  });
}

export function sellerParcel(order:Order,sellerId:string) {
  if ((order.apna && order.apna.state!=="booked") || order.hhc?.state==="awaiting_admin" || !order.shippingAddress || !["pending","processing"].includes(order.status) ||
      (order.paymentProvider==="cod" ? order.paymentStatus!=="pending" : order.paymentStatus!=="paid")) return;
  const mode = `seller_${sellerId}` as const;
  const group=shipments(order).find(g=>g.mode===mode);
  if (!group) return;
  return {
    id:order.id, orderNumber:order.orderNumber, address:order.shippingAddress,
    due:{amountMinor:group.due,currency:order.total.currency},
    lines:group.items.map(i=>({title:i.productName,variant:i.variantName,quantity:i.quantity})),
    tracking:order.parcels?.[mode]
  };
}
