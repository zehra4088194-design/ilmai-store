import {z} from "zod";

export const planSchema=z.object({
  term:z.enum(["month","year","days","unlimited"]),
  days:z.number().int().min(1).max(3650).optional(),
  limit:z.number().int().min(0).max(1000000).nullable(),
  scope:z.enum(["qr","seller"])
}).refine(p=>p.term!=="days" || !!p.days,"Enter a duration in days");
export type SellerPlan=z.infer<typeof planSchema>;

export function planFields(plan:SellerPlan, now=new Date()){
  // Calendar terms in Pakistan time, clamped to the last day of the target month.
  const offset=5*3600000;
  const end=new Date(now.getTime()+offset);
  if(plan.term==="days") end.setUTCDate(end.getUTCDate()+plan.days!);
  else {
    const day=end.getUTCDate();
    end.setUTCMonth(end.getUTCMonth()+(plan.term==="month"?1:12),1);
    const last=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate();
    end.setUTCDate(Math.min(day,last));
  }
  const expiry=plan.term==="unlimited"?null:new Date(end.getTime()-offset).toISOString();
  return {qr_limit:plan.limit,qr_used:0,qr_cycle:crypto.randomUUID(),qr_expires_at:expiry,
    seller_expires_at:plan.scope==="seller"?expiry:null};
}
export function expired(date?:string|null){return !!date && Date.parse(date)<=Date.now();}
export function displayDate(date?:string|null){
  return date?new Date(date).toLocaleString("en-GB",{timeZone:"Asia/Karachi",dateStyle:"medium",timeStyle:"short"})+" PKT":"No expiry";
}
