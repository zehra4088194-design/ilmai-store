import {requireAdmin} from "@/lib/auth/admin";
import {createSupabaseAdminClient} from "@/lib/supabase/server-admin";
import {isAppError,ValidationError} from "@/lib/errors";
import {maxBytes,readMarkaz} from "@/lib/markaz";
import {ProductService} from "@/services/ProductService";
import {AuditLogService} from "@/services/AuditLogService";

export async function POST(request:Request){
  try{
    const admin=await requireAdmin();
    const offset=Number(request.headers.get("x-markaz-offset")||0);
    if(!Number.isInteger(offset)||offset<0||offset>=500||!request.body ||
        request.headers.get("content-type")!=="application/octet-stream")
      throw new ValidationError("Invalid Markaz upload.");
    const reader=request.body.getReader(),chunks:Uint8Array[]=[];
    let size=0;
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>maxBytes){await reader.cancel();throw new ValidationError("Maximum file size is 8 MB.");}
      chunks.push(value);
    }
    let products;
    try{products=readMarkaz(Buffer.concat(chunks));}
    catch{throw new ValidationError("Use an original Markaz Shopify XLSX export of up to 500 products. Check SKUs, prices and images.");}
    const batch=products.slice(offset,offset+10);
    if(!batch.length)throw new ValidationError("Empty batch.");
    const db=createSupabaseAdminClient();
    const existing=await db.from("products").select("id,slug,metadata").in("slug",batch.map(p=>p.input.slug));
    if(existing.error)throw new ValidationError("Unable to check duplicates. Retry.");
    const rows=[];
    for(const {info,input,blocked} of batch){
      const summary={title:input.title,sku:info.id,variants:input.variants.length,images:info.images.length,price:input.basePriceMinor/100};
      const previous=existing.data.find(p=>p.slug===input.slug);
      if(previous){
        const match=previous.metadata?.markaz?.id===info.id;
        rows.push({...summary,id:match?previous.id:undefined,status:match?"Already imported":"Slug in use"});
        continue;
      }
      if(blocked){
        rows.push({...summary,status:"Skipped · COD unavailable or unconfirmed"});
        continue;
      }
      try{
        const product=await ProductService.adminCreate(input,undefined,info);
        rows.push({...summary,id:product.id,status:"Draft"});
        await AuditLogService.record({actorId:admin.userId,actorRole:admin.role,action:"markaz.import",
          entityType:"product",entityId:product.id,metadata:{sourceId:info.id}});
      }catch(e){
        rows.push({...summary,status:isAppError(e)?e.publicMessage:"Check Products and retry"});
      }
    }
    return Response.json({rows,total:products.length});
  }catch(e){
    if(isAppError(e))return Response.json({error:e.publicMessage},{status:e.statusCode});
    return Response.json({error:"Check Products and drop the file again. Existing products are skipped."},{status:500});
  }
}
