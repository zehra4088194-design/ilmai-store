import { z } from "zod";
import type {Order} from "@/types/domain";

const reference = z.string().trim().min(1).max(100);
export const dispatchRequest = z.discriminatedUnion("action", [
  z.object({action:z.literal("record"), mode:z.enum(["local","third_party"]), tracking:reference, carrier:reference}),
  z.object({action:z.literal("book"), weightKg:z.number().positive().max(500)}),
  z.object({action:z.literal("collect"), receipt:reference}),
  z.object({action:z.literal("return"), reference})
]);
export const courierReply = z.object({tracking:reference,carrier:reference});

export function collectionMinor(isCod:boolean,total:number){
  if(!Number.isSafeInteger(total)||total<0) throw new Error("Invalid order total");
  return isCod?total:0;
}

export function shipments(order:Pick<Order,"items"|"localVariants"|"paymentProvider"|"total"|"shipping">) {
  const goods=order.items.filter(i=>["physical","book"].includes(i.productType));
  const local=goods.filter(i=>i.variantId && order.localVariants?.includes(i.variantId));
  const direct=goods.filter(i=>!local.includes(i));
  const total=collectionMinor(order.paymentProvider==="cod",order.total.amountMinor);
  const sum=(items:typeof goods)=>items.reduce((value,item)=>value+item.lineTotal.amountMinor,0);
  // Allocate the single delivery fee to the local parcel. Round its share of
  // discounted merchandise to whole PKR; assign the exact remainder to direct.
  const fee=Math.min(total,order.shipping.amountMinor);
  const localDue=!local.length?0:!direct.length?total:Math.min(total,fee+
    Math.round((total-fee)*sum(local)/Math.max(1,sum(goods))/100)*100);
  return [
    {mode:"local" as const,items:local,due:localDue},
    {mode:"third_party" as const,items:direct,due:total-localDue}
  ].filter(group=>group.items.length);
}
