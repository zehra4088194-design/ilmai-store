import {z} from "zod";
import {requireAdmin} from "@/lib/auth/admin";
import {draft} from "@/lib/hhc";
import {isAppError,parseOrThrow,ValidationError} from "@/lib/errors";
import {adminCreateProductSchema} from "@/validators/product";
import {activate,catalog,profiles,refreshHhc} from "@/services/HhcService";
import {ProductService} from "@/services/ProductService";
import {AuditLogService} from "@/services/AuditLogService";

const query={search:z.string().trim().max(150),page:z.number().int().min(1).max(100000)};
const price=z.number().int().min(0).max(1000000);
const schema=z.discriminatedUnion("action",[
  z.object({action:z.literal("activate")}),
  z.object({action:z.literal("profiles")}),
  z.object({action:z.literal("refresh"),id:z.string().uuid()}),
  z.object({action:z.literal("search"),...query}),
  z.object({action:z.literal("import"),...query,id:z.number().int().positive(),margin:price,delivery:price,bulky:z.boolean()})
]);

export async function POST(req:Request){
  try{
    const admin=await requireAdmin();
    if(!req.headers.get("content-type")?.startsWith("application/json")) throw new ValidationError("Expected JSON.");
    const input=parseOrThrow(schema,await req.json());
    switch(input.action){
      case "activate":
        await activate();
        return Response.json({ok:true});
      case "profiles":
        return Response.json({profiles:await profiles()});
      case "refresh":
        await refreshHhc(input.id);
        return Response.json({ok:true});
      case "search":
        return Response.json(await catalog(input.search,input.page));
      case "import":{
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
