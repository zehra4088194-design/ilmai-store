import {applyStock} from "@/services/SupplierStockService";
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
    catch{throw new ValidationError("Use an original Markaz Shopify XLSX export of up to 500 products. Check SKUs, prices, images and whole-number quantities.");}
    const batch=products.slice(offset,offset+10);
    if(!batch.length)throw new ValidationError("Empty batch.");
    const db=createSupabaseAdminClient();
    const existing=await db.from("products").select("id,slug,metadata,seller_id").in("slug",batch.map(p=>p.input.slug));
    if(existing.error)throw new ValidationError("Unable to check duplicates. Retry.");
    const rows=[];
    for(const {info,input,blocked,quantities} of batch){
      const summary={title:input.title,sku:info.id,variants:input.variants.length,images:info.images.length,price:input.basePriceMinor/100};
      const previous=existing.data.find(p=>p.slug===input.slug);
      if(blocked){
        rows.push({...summary,status:"Skipped · COD unavailable or unconfirmed"});
        continue;
      }
      if(previous){
        if(previous.seller_id||previous.metadata?.fulfillment_mode!=="markaz"||previous.metadata?.markaz?.id!==info.id){
          rows.push({...summary,status:"Skipped · different supplier or slug in use"});
          continue;
        }
        const skus=Object.keys(quantities);
        const old=previous.metadata.markaz.skus;
        let status="Unchanged · quantity blank";
        if(!Array.isArray(old)||info.skus.some(s=>!old.includes(s))) status="Skipped · review changed SKUs";
        else if(skus.length){
          try {
            const {updated,hidden}=await applyStock("markaz",previous.id,info.id,quantities,null,null);
            status="Stock updated · "+updated+" SKU(s)"+(hidden?" · hidden":"");
            await AuditLogService.record({actorId:admin.userId,actorRole:admin.role,action:"markaz.stock",entityType:"product",entityId:previous.id,metadata:{sourceId:info.id,updated,hidden}});
          }catch{status="Stock update failed · check settings and SKUs";}
        }
        rows.push({...summary,id:previous.id,status});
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
    return Response.json({error:"Check Products and drop the file again. Existing products only receive explicit stock updates."},{status:500});
  }
}
