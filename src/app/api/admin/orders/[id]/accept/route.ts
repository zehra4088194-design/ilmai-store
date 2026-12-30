import {requireAdmin} from "@/lib/auth/admin";
import {createSupabaseAdminClient} from "@/lib/supabase/server-admin";
import {isAppError} from "@/lib/errors";
import {AuditLogService} from "@/services/AuditLogService";

export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  try{
    const admin=await requireAdmin();
    if(!request.headers.get("content-type")?.startsWith("application/json"))return new Response(null,{status:415});
    const {id}=await params;
    // An HHC order must use its own explicit confirmation and supplier claim.
    const result=await createSupabaseAdminClient().from("orders").update({status:"processing"})
      .eq("id",id).eq("status","pending").eq("payment_status","pending")
      .eq("metadata->>payment_method","cod").is("metadata->apna",null).is("metadata->apna_variants",null).is("metadata->hhc",null).is("metadata->hhc_variants",null)
      .select("id").maybeSingle();
    if(!result.data||result.error)return Response.json({error:"Order changed or requires supplier confirmation."},{status:409});
    await AuditLogService.record({actorId:admin.userId,actorRole:admin.role,action:"order.accept",entityType:"order",entityId:id});
    return Response.json({ok:true});
  }catch(e){
    if(isAppError(e))return Response.json({error:e.publicMessage},{status:e.statusCode});
    return Response.json({error:"Unable to confirm order."},{status:500});
  }
}
