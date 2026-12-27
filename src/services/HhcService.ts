import "server-only";
import {z} from "zod";
import {ValidationError} from "@/lib/errors";
import {cityCode,confirmedIds,parcel,productSchema,profilePath,verifiedProfiles,catalogPath,reference,type Mapping,type HhcStatus} from "@/lib/hhc";
import type {Order} from "@/types/domain";
import {createSupabaseAdminClient} from "@/lib/supabase/server-admin";

import {hhcRecord, hhcQuantities} from "@/lib/supplier-stock";
import type {ImportInfo} from "@/lib/hhc";
const base="https://api.hhcdropshipping.com/api/dropshipper/open/";
class Rejected extends ValidationError {}

async function request(path:string,body?:unknown):Promise<unknown>{
  const key=process.env.HHC_APP_KEY?.trim();
  if(!key) throw new ValidationError("HHC is not configured.");
  const response=await fetch(base+path,{
    method:body?"POST":"GET",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000),
    headers:{"app-key":key,"User-Agent":"IlmAIStore/1.0","Content-Type":"application/json",Accept:"application/json"},
    body:body?JSON.stringify(body):undefined
  });
  if(response.status===403 && path==="verify_app_key")
    throw new Rejected("HHC activation declined (403). The key may already be active. Try Check business profiles before activating again.");
  if(response.status===403 && !body)
    throw new Rejected("HHC denied access (403). Check the configured app key and its permissions.");
  if(response.status===422 && !body)
    throw new Rejected("HHC rejected the query parameters (422).");
  if(response.status===429) throw new Rejected("HHC rate limit reached (429). Please wait before trying again.");
  if([403,422].includes(response.status)) throw new Rejected("HHC declined the request ("+response.status+"). Check activation, stock, city and price.");
  if(!response.ok) throw Error("HHC unavailable");
  return response.json();
}

export async function readHhcStock(source:ImportInfo,title:string,skus:string[]){
  if(source.slug && /^[a-zA-Z0-9_-]+$/.test(source.slug)){
    const record=hhcRecord(await request("product/slug/"+encodeURIComponent(source.slug)),source.id);
    const quantities=hhcQuantities(record,source,skus);
    if(quantities)return quantities;
  }
  // Older imports predate storage of the HHC slug. Require an exact ID match.
  const search=(source.searchName||title).trim().slice(0,150);
  if(!search)return;
  const row=hhcRecord(await request(catalogPath(search,1)),source.id);
  return hhcQuantities(row,source,skus);
}

export async function activate(){
  const result=await request("verify_app_key",{app_key:process.env.HHC_APP_KEY?.trim(),website_url:"https://ilmai.store"});
  z.object({success:z.literal(true)}).parse(result);
}

export async function catalog(search:string,page:number){
  const result=z.object({data:z.array(z.unknown()),last_page:z.coerce.number()}).parse(await request(catalogPath(search,page)));
  const products=result.data.flatMap(item=>{
    const parsed=productSchema.safeParse(item);
    return parsed.success?[parsed.data]:[];
  });
  return {products,lastPage:result.last_page,skipped:result.data.length-products.length};
}

export async function profiles(){
  return verifiedProfiles(await request(profilePath));
}

export async function prepareHhc(order:Order,links:Record<string,Mapping>,bulky:boolean){
  const group=parcel(order,links);
  if(!group) return;
  const addr=order.shippingAddress!;
  const address=[addr.line1,addr.line2,addr.postalCode].filter(Boolean).join(", ");
  if(address.length>200) throw new ValidationError("Shorten the delivery address to 200 characters.");
  try{
    const [list,cities]=await Promise.all([profiles(),request("courier_cities"+(bulky?"?is_bulk_order=true":""))]);
    const selected=process.env.HHC_BP_ID?.trim();
    const profile=selected?list.find(p=>String(p.id)===selected):list.find(p=>p.bpDefault)??(list.length===1?list[0]:undefined);
    if(!profile) throw Error("No verified profile");
    const preview={products:group.products,payment_method:"cod",shp_type:bulky?2:1,destination_city:cityCode(cities,addr.city)};
    const quote=z.object({total:z.object({total:z.coerce.number().positive()})}).parse(await request("checkout",preview));
    if(quote.total.total>group.sell_price) throw new ValidationError("HHC delivery costs have changed. Contact the store before ordering.");
    return {...preview,sell_price:group.sell_price,bp_id:profile.id,order_ref_id:reference(order.id),
      full_name:addr.fullName,address,phone:addr.phone.replace(/[\s()-]/g,"").replace(/^\+?92/,"0")};
  }catch(e){
    if(e instanceof ValidationError && !(e instanceof Rejected)) throw e;
    throw new ValidationError("HHC shipping is unavailable for this basket. Try again later or remove the HHC items.");
  }
}

// The CAS below is the only way to reach the supplier order POST. Never
// reset sending/check/rejected on timeout or on a lost response.
export async function confirmHhc(order:Order, actorId:string){
  const db=createSupabaseAdminClient();
  const {data:row}=await db.from("orders").select("metadata,updated_at").eq("id",order.id).single();
  const source=row?.metadata?.hhc_source;
  if(!row || !source || order.hhc?.state!=="awaiting_admin" ||
    row.metadata.hhc?.state!=="awaiting_admin" || row.metadata.hhc.ref!==reference(order.id))
    throw new ValidationError("Already handled or not ready. Refresh requests.");
  const payload=await prepareHhc(order,source.links,source.bulky);
  if(!payload)throw new ValidationError("Missing HHC items.");
  const orderId=order.id;
  const metadata={...row.metadata,hhc_confirmed_by:actorId,hhc_confirmed_at:new Date().toISOString()};
  const sending:HhcStatus={state:"sending",ref:payload.order_ref_id};
  const claim=await db.from("orders").update({status:"processing",metadata:{...metadata,hhc:sending}})
    .eq("id",orderId).eq("updated_at",row.updated_at).eq("status","pending").eq("payment_status","pending")
    .eq("metadata->hhc->>state","awaiting_admin").select("updated_at").maybeSingle();
  if(!claim.data || claim.error) throw new ValidationError("Order changed. Refresh before taking further action.");
  let result:HhcStatus;
  try{
    const ids=confirmedIds(await request("orders",payload),sending.ref);
    result={...sending,state:"booked",ids};
  }catch(e){
    result={...sending,state:e instanceof Rejected?"rejected":"check"};
  }
  const saved=await db.from("orders").update({metadata:{...metadata,hhc:result}})
    .eq("id",orderId).eq("updated_at",claim.data.updated_at).select("id").single();
  if(saved.error || result.state!=="booked") throw new ValidationError("Check HHC reference "+sending.ref+". Do not resend.");
}

export async function refreshHhc(orderId:string){
  const db=createSupabaseAdminClient();
  const {data}=await db.from("orders").select("metadata,updated_at").eq("id",orderId).single();
  const prior:HhcStatus=data?.metadata?.hhc;
  if(!prior?.ids?.length) throw new ValidationError("No HHC booking to check.");
  const statuses:string[]=[];
  for(const id of prior.ids){
    const detail=z.object({id:z.coerce.number(),order_status_name:z.string()}).parse(await request("order/"+id));
    if(detail.id!==id) throw Error("Mismatched order");
    statuses.push(detail.order_status_name);
  }
  const saved=await db.from("orders").update({metadata:{...data!.metadata,hhc:{...prior,statuses}}})
    .eq("id",orderId).eq("updated_at",data!.updated_at).select("id").single();
  if(saved.error) throw new ValidationError("Order changed. Refresh and retry.");
}
