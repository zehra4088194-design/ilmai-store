import {z} from "zod";
import type {Order} from "@/types/domain";
import {shipments} from "./dispatch";
import {pakistaniMobile} from "./cod";

export const flashipConfig=z.object({
  FLASHIP_API_KEY:z.string().trim().min(1),
  FLASHIP_PICKUP_ID:z.string().trim().min(1),
  FLASHIP_COMPANY:z.string().trim().min(1),
  FLASHIP_SERVICE:z.enum(["overnight","overland","detain"])
});
type Config=z.infer<typeof flashipConfig>;

export function bookingPayload(order:Order, config:Config, weight:number) {
  const group=shipments(order).find(g=>g.mode==="local");
  const address=order.shippingAddress;
  if(!group || !address || address.country!=="PK" || !pakistaniMobile(address.phone) ||
     order.total.currency!=="PKR" || order.parcels?.local || order.bookingPending ||
     group.due%100!==0 || !(weight>0 && weight<=500)) throw Error("Not bookable");
  return {
    consigneeName:address.fullName,consigneePhone1:address.phone.replace(/[\s()-]/g,"").replace(/^\+?92/,"0"),
    consigneeAddress:[address.line1,address.line2,address.postalCode].filter(Boolean).join(", "),
    destinationCity:address.city,codAmount:String(group.due/100),
    productName:group.items.map(i=>i.productName+" × "+i.quantity).join(", "),
    productWeight:String(weight),productPieces:String(group.items.reduce((n,i)=>n+i.quantity,0)),
    courierCompany:config.FLASHIP_COMPANY,courierOption:config.FLASHIP_SERVICE,
    pickuplocation:config.FLASHIP_PICKUP_ID,externalref:order.orderNumber+"-L"
  };
}

export async function bookLocal(payload:ReturnType<typeof bookingPayload>,config:Config,send:typeof fetch=fetch){
  const response=await send("https://partners.flaship.pk/api/integration/bookings/",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),
    headers:{"Content-Type":"application/json","X-API-KEY":config.FLASHIP_API_KEY},
    body:JSON.stringify(payload)
  });
  if(!response.ok) throw Error("Check courier dashboard");
  const result=z.object({success:z.literal(true),trackingId:z.string().trim().min(1).max(100)}).parse(await response.json());
  return {carrier:config.FLASHIP_COMPANY, tracking:result.trackingId};
}
