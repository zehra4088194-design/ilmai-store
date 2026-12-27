import { z } from "zod";
import { shipments } from "./dispatch";
import { ValidationError } from "./errors";
import type { Order } from "@/types/domain";

const id = z.coerce.number().int().positive().safe();
const flag = z.union([z.boolean(),z.literal(1),z.literal(0),z.literal("1"),z.literal("0")])
  .transform(x=>x===true || x===1 || x==="1");
export const profileSchema = z.object({id, bpName:z.string(), isVerified:flag, bpDefault:flag.optional(),
  bpActive:flag.optional(), bp_active:flag.optional()});

// HHC's default profile listing is active and verified. Text boolean
// query filters can return empty profiles or reject a product search.
export const profilePath="businessProfiles?paginate=100";
export function verifiedProfiles(payload:unknown){
  return z.object({data:z.array(profileSchema)}).parse(payload).data
    .filter(p=>p.isVerified && p.bpActive!==false && p.bp_active!==false);
}
export function catalogPath(search:string,page:number){
  const query=new URLSearchParams();
  if(search.trim()) query.set("search",search.trim());
  query.set("page",String(page));
  query.set("paginate","20");
  return "products?"+query;
}
const quantity = z.coerce.number().int().nonnegative().nullish();
const variant = z.object({
  id, name:z.string().nullish(), status:z.coerce.number(), quantity,
  sale_price:z.coerce.number().positive().optional(), wholesalePrice:z.coerce.number().positive().optional(),
  product_thumbnail:z.string().nullish()
});
export const productSchema = z.object({
  id, slug:z.string().nullish(), name:z.string().trim().min(1), type:z.enum(["simple","variable"]),
  description:z.string().nullish(), wholesalePrice:z.coerce.number().nullish(),
  salePrice:z.coerce.number().nullish(), quantity, store_name:z.string().nullish(),
  stock_status_name:z.string().nullish(), product_thumbnail:z.string().nullish(),
  product_galleries:z.array(z.string()).nullish(), variations:z.preprocess(value=>Array.isArray(value)
    ? value.filter(v=>v?.status===1 || v?.status==="1" || v?.status===true)
    : value,z.array(variant).nullish())
});
export type Source = z.infer<typeof productSchema>;
export type Mapping = {product_id:number; variation_id?:number};
export type ImportInfo = {id:number;slug?:string;searchName?:string; skus:Record<string,Mapping>; images:string[]; bulky:boolean};
export type HhcStatus = {state:"awaiting_admin"|"preparing"|"sending"|"booked"|"rejected"|"check"; ref:string; ids?:number[]; statuses?:string[]};

export function options(p:Source) {
  const out = /out of stock/i.test(p.stock_status_name??"");
  if (p.type==="simple") return [{id:0,name:"Standard",cost:Number(p.wholesalePrice),stock:out?0:p.quantity??0}];
  return (p.variations??[]).filter(v=>v.status===1).map(v=>({
    id:v.id,name:v.name?.trim()||"Option "+v.id,cost:Number(v.wholesalePrice??v.sale_price),stock:out?0:v.quantity??0
  }));
}

export function draft(p:Source,margin:number,delivery:number,bulky:boolean) {
  const skus:ImportInfo["skus"]={};
  const variants=options(p).map((v,i)=>{
    if (!(v.cost>0)) throw new ValidationError("Missing HHC cost. Check the product in HHC.");
    const sku="HHC-"+p.id+"-"+v.id;
    skus[sku]={product_id:p.id,...(v.id?{variation_id:v.id}:{})};
    return {sku,name:v.name.slice(0,120),priceMinor:Math.ceil(v.cost+margin)*100,
      stockQuantity:v.stock,isDefault:i===0,requiresShipping:true};
  });
  if (!variants.length || !variants.some(v=>v.stockQuantity>0))
    throw new ValidationError("No enabled HHC option with stock.");
  const images=[...new Set([p.product_thumbnail,...p.product_galleries??[],...p.variations?.map(v=>v.product_thumbnail)??[]]
    .filter((x):x is string=>!!x && /^https:\/\/[a-z0-9.-]+\//i.test(x) && !x.includes("\\")))].slice(0,10);
  return {info:{id:p.id,skus,images,bulky,slug:p.slug??undefined,searchName:p.name.slice(0,150)},input:{
    slug:"hhc-"+p.id,title:p.name.slice(0,200),productType:"physical",status:"draft",
    description:(p.description??"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim().slice(0,10000),
    basePriceMinor:variants[0]!.priceMinor,deliveryFeeMinor:delivery*100,variants
  }};
}

export function reference(orderId:string) {
  return "IL"+orderId.replaceAll("-","").slice(0,10).toUpperCase();
}

export function parcel(order:Order, links:Record<string,Mapping>) {
  const group=shipments(order).find(g=>g.mode==="hhc");
  if (!group) return;
  if (order.paymentProvider!=="cod" || order.paymentStatus!=="pending" || order.total.currency!=="PKR" ||
      order.status!=="pending" || order.parcels?.hhc || group.due<100)
    throw new ValidationError("Invalid HHC parcel.");
  const products=group.items.map(i=>{
    const link=i.variantId && links[i.variantId];
    if (!link || !Number.isSafeInteger(i.quantity) || i.quantity<1)
      throw new ValidationError("HHC option unavailable. Refresh cart.");
    return {...link,quantity:i.quantity};
  });
  return {products,sell_price:group.due/100};
}

export function cityCode(cities:unknown,city:string) {
  const norm=(x:string)=>x.trim().toLowerCase().replace(/\s+/g," ");
  const match=z.array(z.object({id:z.string(),cityName:z.string()})).parse(cities)
    .find(c=>/^\d+-\d+$/.test(c.id) && [c.cityName,c.cityName.replace(/-[^-]+$/,"")].some(x=>norm(x)===norm(city)));
  if (!match) throw new ValidationError("HHC delivery unavailable. Check the exact city name.");
  return match.id;
}

export function confirmedIds(reply:unknown,ref:string) {
  const rows=z.array(z.object({id,order_ref_id:z.string().nullish()})).nonempty().parse(Array.isArray(reply)?reply:[reply]);
  if (rows.some(r=>r.order_ref_id && r.order_ref_id!==ref && !new RegExp("^"+ref+"-\\d+$").test(r.order_ref_id)))
    throw Error("Unexpected HHC reference");
  return rows.map(r=>r.id);
}
