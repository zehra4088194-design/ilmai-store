import {z} from "zod";
import {requireAdmin} from "@/lib/auth/admin";
import {createSupabaseAdminClient} from "@/lib/supabase/server-admin";
import {draft} from "@/lib/hhc";
import {isAppError,parseOrThrow,ValidationError} from "@/lib/errors";
import {adminCreateProductSchema} from "@/validators/product";
import {OrderService} from "@/services/OrderService";
import {confirmHhc,activate,catalog,profiles,refreshHhc} from "@/services/HhcService";
import {ProductService} from "@/services/ProductService";
import {AuditLogService} from "@/services/AuditLogService";

const query={search:z.string().trim().max(150),page:z.number().int().min(1).max(100000)};
const price=z.number().int().min(0).max(1000000);
const schema=z.discriminatedUnion("action",[
  z.object({action:z.literal("confirm"),id:z.string().uuid()}),
  z.object({action:z.literal("activate")}),
  z.object({action:z.literal("profiles")}),
  z.object({action:z.literal("refresh"),id:z.string().uuid()}),
  z.object({action:z.literal("search"),...query}),
  z.object({action:z.literal("import"),...query,id:z.number().int().positive(),margin:price,delivery:price,bulky:z.boolean()})
]);

async function imported(ids:number[]){
  const found:Record<number,string>={};
  if(!ids.length)return found;
  const {data,error}=await createSupabaseAdminClient().from("products")
    .select("id,slug,metadata").is("seller_id",null).in("slug",ids.map(id=>"hhc-"+id));
  if(error)throw new ValidationError("Could not check existing imports. Retry.");
  for(const item of data){
    const id=item.metadata?.hhc?.id;
    if(item.metadata?.fulfillment_mode==="hhc" && ids.includes(id) && item.slug==="hhc-"+id)
      found[id]=item.id;
  }
  return found;
}

export async function POST(req:Request){
  try{
    const admin=await requireAdmin();
    if(!req.headers.get("content-type")?.startsWith("application/json")) throw new ValidationError("Expected JSON.");
    const input=parseOrThrow(schema,await req.json());
    switch(input.action){
      case "confirm":
        await confirmHhc(await OrderService.getByIdAdmin(input.id),admin.userId);
        return Response.json({ok:true});
      case "activate":
        await activate();
        return Response.json({ok:true});
      case "profiles":
        return Response.json({profiles:await profiles()});
      case "refresh":
        await refreshHhc(input.id);
        return Response.json({ok:true});
      case "search":{
        const page=await catalog(input.search,input.page);
        return Response.json({...page,existing:await imported(page.products.map(p=>p.id))});
      }
      case "import":{
        const previous=(await imported([input.id]))[input.id];
        if(previous)return Response.json({id:previous,existing:true});
        // Never trust submitted product metadata, images, costs or variation IDs.
        const page=await catalog(input.search,input.page);
        const product=page.products.find(p=>p.id===input.id);
        if(!product) throw new ValidationError("HHC results changed. Search again.");
        const data=draft(product,input.margin,input.delivery,input.bulky);
        const created=await ProductService.adminCreate(adminCreateProductSchema.parse(data.input),data.info);
        await AuditLogService.record({actorId:admin.userId,actorRole:admin.role,action:"hhc.import",
          entityType:"product",entityId:created.id,metadata:{sourceId:product.id}});
        return Response.json({id:created.id},{status:201});
      }
    }
  }catch(e){
    if(isAppError(e))return Response.json({error:e.publicMessage},{status:e.statusCode});
    return Response.json({error:"HHC request could not be verified. Check your key, profile and catalog."},{status:502});
  }
}
