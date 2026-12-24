import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { isAppError, ValidationError } from "@/lib/errors";
import { OrderService } from "@/services/OrderService";
import { AuditLogService } from "@/services/AuditLogService";
import { InventoryService } from "@/services/InventoryService";
import { dispatchRequest, supplierReply, courierReply, collectionMinor } from "@/lib/dispatch";

async function send(kind:"supplier"|"courier", id:string, payload:unknown) {
  const prefix = kind.toUpperCase();
  const url = process.env[prefix+"_BOOKING_URL"];
  const token = process.env[prefix+"_BOOKING_TOKEN"];
  if (!url || !token || new URL(url).protocol !== "https:")
    throw new ValidationError("Configure the integration or enter an existing booking reference.");
  const response = await fetch(url, {
    method:"POST", redirect:"error", signal:AbortSignal.timeout(12000),
    headers:{"Content-Type":"application/json", Authorization:"Bearer "+token,"Idempotency-Key":kind+"-"+id},
    body:JSON.stringify(payload)
  });
  if (!response.ok) throw new Error("Provider error");
  return response.json();
}

export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const admin = await requireAdmin();
    const {id} = await params;
    const input = dispatchRequest.parse(await request.json());
    const db = createSupabaseAdminClient();
    const order = await OrderService.getByIdAdmin(id);
    const cod = order.paymentProvider === "cod";
    if (!order.shippingAddress || !order.items.length || !order.items.every(i=>["physical","book"].includes(i.productType)) ||
      (!cod && order.paymentStatus !== "paid") || (cod && order.paymentStatus !== "pending") ||
      !["pending","processing"].includes(order.status)) throw new ValidationError("This order cannot be dispatched.");
    const {data:row,error} = await db.from("orders").select("metadata,updated_at,tracking_number,shipped_at").eq("id",id).single();
    if (error) throw error;
    if ((row.tracking_number ?? undefined) !== order.trackingNumber || (row.shipped_at ?? undefined) !== order.shippedAt) throw new ValidationError("Shipment changed. Refresh first.");
    const metadata = row.metadata ?? {};
    const items = order.items.map(i=>({variantId:i.variantId, title:i.productName, variant:i.variantName, quantity:i.quantity}));
    const base = { orderNumber:order.orderNumber, items };
    const update = async (values:Record<string,unknown>) => {
      const {data,error} = await db.from("orders").update(values).eq("id",id).eq("updated_at",row.updated_at)
        .eq("status",order.status).eq("payment_status",order.paymentStatus).select("id").maybeSingle();
      if (error || !data) throw new ValidationError("Order changed. Check provider records and refresh.");
    };
    if (input.action === "supplier" || input.action === "courier") {
      if (order.shippedAt || metadata.supplier_ref !== order.supplierRef || (input.action==="supplier") === Boolean(order.supplierRef))
        throw new ValidationError("Check the current dispatch stage.");
      const manual = input.action==="supplier" ? input.reference : input.tracking;
      if (!manual) {
        const prefix = input.action.toUpperCase();
        if (!process.env[prefix+"_BOOKING_URL"] || !process.env[prefix+"_BOOKING_TOKEN"])
          throw new ValidationError("Integration offline. Enter a manual reference.");
        if (metadata.booking) throw new ValidationError("Booking already requested. Reconcile manually.");
        const lock = await db.from("orders").update({status:"processing",metadata:{...metadata,booking:input.action}})
          .eq("id",id).eq("updated_at",row.updated_at).eq("status",order.status).is("metadata->>booking",null).select("updated_at").maybeSingle();
        if (!lock.data) throw new ValidationError("Booking in progress. Refresh.");
        row.updated_at = lock.data.updated_at;
        order.status = "processing";
      }
      if (input.action==="supplier") {
        const result = supplierReply.parse(input.reference ? input : await send("supplier",id,base));
        await update({status:"processing",metadata:{...metadata,booking:null,supplier_ref:result.reference}});
      } else {
        const result = courierReply.parse(input.tracking ? input : await send("courier",id,{
          ...base, supplierReference:order.supplierRef, recipient:order.shippingAddress,
          currency:order.total.currency, collectMinor:collectionMinor(cod,order.total.amountMinor)
        }));
        await update({status:"processing",metadata:{...metadata,booking:null},shipping_carrier:result.carrier,
          tracking_number:result.tracking,shipped_at:new Date().toISOString(),fulfillment_status:"partially_fulfilled"});
      }
    } else if (input.action==="collect") {
      if (!cod || !order.trackingNumber || !order.shippedAt) throw new ValidationError("Only shipped COD orders can be settled.");
      await update({payment_status:"paid",status:"fulfilled",fulfillment_status:"fulfilled",
        delivered_at:new Date().toISOString(),metadata:{...metadata,cod_receipt:input.receipt}});
    } else {
      if (!cod || order.status!=="processing") throw new ValidationError("Expected an in-progress COD order.");
      await update({status:"cancelled",metadata:{...metadata,return_ref:input.reference}});
      await InventoryService.refundForOrder(id);
    }
    await AuditLogService.record({actorId:admin.userId,actorRole:admin.role,action:"dispatch."+input.action,entityType:"order",entityId:id,metadata:{orderNumber:order.orderNumber}});
    return Response.json({ok:true});
  } catch(e) {
    if (isAppError(e)) return Response.json({error:e.publicMessage},{status:e.statusCode});
    return Response.json({error:"Check references and provider booking status before retrying."},{status:400});
  }
}
