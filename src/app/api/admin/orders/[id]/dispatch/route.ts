import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { isAppError, ValidationError } from "@/lib/errors";
import { OrderService } from "@/services/OrderService";
import { AuditLogService } from "@/services/AuditLogService";
import { InventoryService } from "@/services/InventoryService";
import { dispatchRequest, courierReply, shipments } from "@/lib/dispatch";
import { flashipConfig, bookingPayload, bookLocal } from "@/lib/flaship";

export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const admin=await requireAdmin();
    const {id}=await params;
    const input=dispatchRequest.parse(await request.json());
    const db=createSupabaseAdminClient();
    const {data:row,error}=await db.from("orders").select("metadata,updated_at").eq("id",id).single();
    if(error) throw error;
    const order=await OrderService.getByIdAdmin(id);
    const groups=shipments(order);
    const cod=order.paymentProvider==="cod";
    if(!order.shippingAddress || !groups.length || (!cod && order.paymentStatus!=="paid") ||
      (cod && order.paymentStatus!=="pending") || !["pending","processing"].includes(order.status))
      throw new ValidationError("Order is not open for dispatch.");
    const metadata=row.metadata??{};
    if (order.apna && order.apna.state!=="booked") throw new ValidationError("Verify the ApnaDropship booking first.");
    if (order.hhc?.state==="awaiting_admin") throw new ValidationError("Confirm the HHC request first.");
    if (!order.parcels?.hhc && ["sending","preparing"].includes(metadata.hhc?.state) && Date.now()-Date.parse(row.updated_at)<60000)
      throw new ValidationError("HHC booking in progress. Refresh shortly.");
    const save = async (values:Record<string,unknown>) => {
      const result=await db.from("orders").update(values).eq("id",id).eq("updated_at",row.updated_at)
        .eq("status",order.status).eq("payment_status",order.paymentStatus).select("updated_at").maybeSingle();
      if(result.error || !result.data) throw new ValidationError("Refresh and check any existing booking before retrying.");
      row.updated_at=result.data.updated_at;
      order.status="processing";
    }
    if(input.action==="record" || input.action==="book"){
      const mode=input.action==="book"?"local":input.mode;
      const group=groups.find(g=>g.mode===mode);
      if(!group || order.parcels?.[mode] || (order.trackingNumber && !Object.keys(order.parcels??{}).length))
        throw new ValidationError("No open parcel for this delivery mode.");
      let parcel;
      if(input.action==="book"){
        const config=flashipConfig.safeParse(process.env);
        if(!config.success || process.env.FLASHIP_ENABLED!=="true") throw new ValidationError("Automatic booking disabled. Enter tracking manually.");
        if(order.bookingPending) throw new ValidationError("Check the previous request with Flaship and record tracking manually.");
        const ids=group.items.map(i=>i.productId);
        if(ids.some(id=>!id)) throw new ValidationError("Missing product. Use manual tracking.");
        const products=await db.from("products").select("id,metadata,seller_id").in("id",ids);
        if(products.error || !ids.every(id=>products.data.some(p=>p.id===id && !p.seller_id && p.metadata?.fulfillment_mode==="local")))
          throw new ValidationError("Only products still marked Local may be booked.");
        const payload=bookingPayload(order,config.data,input.weightKg);
        await save({status:"processing",metadata:{...metadata,booking:"local"}});
        parcel=await bookLocal(payload,config.data);
      } else {
        parcel=courierReply.parse(input);
      }
      const parcels:NonNullable<typeof order.parcels>={...order.parcels,[mode]:parcel};
      const all=groups.every(g=>parcels[g.mode]);
      const primary=parcels.local??parcel;
      await save({status:"processing",metadata:{...metadata,parcels,booking:mode==="local"?null:metadata.booking},
        shipping_carrier:primary.carrier,tracking_number:primary.tracking,
        shipped_at:all?new Date().toISOString():null,fulfillment_status:"partially_fulfilled"});
    } else if(input.action==="collect"){
      if(!cod || !order.shippedAt || !groups.every(g=>order.parcels?.[g.mode]))
        throw new ValidationError("Record every parcel before confirming cash.");
      await save({payment_status:"paid",status:"fulfilled",fulfillment_status:"fulfilled",
        delivered_at:new Date().toISOString(),metadata:{...metadata,cod_receipt:input.receipt}});
    } else {
      if(!cod || order.status!=="processing") throw new ValidationError("Expected an in-progress COD order.");
      await save({status:"cancelled",metadata:{...metadata,return_ref:input.reference}});
      await InventoryService.refundForOrder(id);
    }
    await AuditLogService.record({actorId:admin.userId,actorRole:admin.role,action:"dispatch."+input.action,entityType:"order",entityId:id,metadata:{orderNumber:order.orderNumber}});
    return Response.json({ok:true});
  } catch(e) {
    if(isAppError(e)) return Response.json({error:e.publicMessage},{status:e.statusCode});
    return Response.json({error:"Check weight, address, phone and booking status. Reconcile uncertain requests in the courier dashboard."},{status:400});
  }
}
