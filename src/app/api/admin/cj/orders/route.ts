import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { isAppError } from "@/lib/errors";
import { CJError } from "@/lib/cj";
import { AuditLogService } from "@/services/AuditLogService";
import { cjOrder, decideCJ, refreshCJ } from "@/services/CJOrders";
export const maxDuration = 120;
export async function POST(req: Request) {
  if (req.headers.get("x-store-action") !== "cj-admin")
    return new Response(null, { status: 403 });
  try {
    const admin = await requireAdmin();
    const { action, id, confirm } = z
      .object({
        action: z.enum(["refresh", "approve", "decline"]),
        id: z.string().uuid(),
        confirm: z.boolean().optional(),
      })
      .parse(await req.json());
    const order = await cjOrder(id);
    if (action === "refresh") await refreshCJ(order, true);
    else {
      if (confirm !== true) throw new CJError("Confirm your decision first.");
      await decideCJ(order, admin.userId, action === "approve");
    }
    await AuditLogService.record({
      actorId: admin.userId,
      actorRole: admin.role,
      action: "cj.order." + action,
      entityType: "cj_orders",
      entityId: id,
    });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof CJError
            ? e.message
            : isAppError(e)
              ? e.publicMessage
              : "Unable to verify this order. Check the order and reload.",
      },
      { status: isAppError(e) ? e.statusCode : 400 },
    );
  }
}
