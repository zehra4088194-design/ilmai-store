import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { isAppError } from "@/lib/errors";
import { providers } from "@/lib/supplier-stock";
import { runStock, saveControls } from "@/services/SupplierStockService";
import { AuditLogService } from "@/services/AuditLogService";

export const maxDuration = 120;
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sync"), provider: z.enum(["hhc", "gelato", "apna"]) }),
  z.object({
    action: z.literal("settings"),
    provider: z.enum(providers),
    autoSync: z.boolean(),
    autoHide: z.boolean(),
  }),
]);
export async function POST(req: Request) {
  if (req.headers.get("x-store-action") !== "supplier-stock")
    return new Response(null, { status: 403 });
  try {
    const admin = await requireAdmin();
    const value = input.safeParse(await req.json().catch(() => null));
    if (!value.success)
      return Response.json(
        { error: "Invalid stock settings." },
        { status: 400 },
      );
    const command = value.data;
    const report =
      command.action === "sync"
        ? await runStock(command.provider, true)
        : await saveControls(
            command.provider,
            command.autoSync,
            command.autoHide,
          );
    await AuditLogService.record({
      actorId: admin.userId,
      actorRole: admin.role,
      action: "supplier." + command.action,
      entityType: "supplier_stock",
      metadata: command,
    });
    return Response.json({ ok: true, report });
  } catch (e) {
    return Response.json(
      {
        error: isAppError(e)
          ? e.publicMessage
          : "Stock management unavailable.",
      },
      { status: isAppError(e) ? e.statusCode : 500 },
    );
  }
}
