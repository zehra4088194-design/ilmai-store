import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { AuditLogService } from "@/services/AuditLogService";
import { expired } from "@/lib/seller-plan";
import { bulkInput, keyOf, type Key } from "@/lib/bulk";
import { isAppError } from "@/lib/errors";
export const maxDuration = 120;
async function apply(
  c: ReturnType<typeof db>,
  item: Key,
  target: "published" | "draft" | "delete",
) {
  const { source, id, status } = item;
  const table = {
    store: "products",
    gelato: "gelato_products",
    cj: "cj_products",
  }[source];
  if (target === "delete") {
    const [orders, col] =
      source === "store"
        ? ["order_items", "product_id"]
        : source === "cj"
          ? ["cj_orders", "product"]
          : ["gelato_orders", "product"];
    const refs = await c.from(orders!).select(col!).eq(col!, id).limit(1);
    if (refs.error || refs.data.length)
      return "Order history protected. Move to draft instead.";
  }
  if (source === "store") {
    const r = await c
      .from("products")
      .select("slug,updated_at,seller_id,status,product_type,metadata")
      .eq("id", id)
      .single();
    const p = r.data;
    if (r.error || !p || p.status !== status)
      return "Changed or unavailable. Reload.";
    if (!p.seller_id && p.slug.startsWith("notes-")) return "Managed by Study.";
    if (target === "published") {
      if (p.seller_id) {
        const s = await c
          .from("sellers")
          .select("status,seller_expires_at")
          .eq("id", p.seller_id)
          .single();
        if (
          s.error ||
          !s.data ||
          s.data.status !== "active" ||
          expired(s.data.seller_expires_at)
        )
          return "Seller must be active.";
      }
      const mode = p.metadata?.fulfillment_mode;
      if (mode === "apna" || mode === "hhc" || mode === "markaz") {
        const ref = p.metadata[mode];
        if (
          p.seller_id ||
          !ref?.id ||
          p.slug !== mode + "-" + ref.id ||
          p.product_type !== "physical"
        )
          return "Check supplier details.";
      }
    }
    const q =
      target === "delete"
        ? c.from(table).delete()
        : c.from(table).update({ status: target });
    const result = await q
      .eq("id", id)
      .eq("updated_at", p.updated_at)
      .eq("status", status)
      .select("id")
      .single();
    if (result.error)
      return "Changed or linked to other records. Review individually.";
  } else {
    if (status === "archived") return "Unknown international listing.";
    if (source === "cj" && target === "published") {
      const r = await c
        .from(table)
        .select("cover,images,stock_out,variants")
        .eq("id", id)
        .single();
      const p = r.data;
      if (
        r.error ||
        !p ||
        !(p.cover || p.images?.length) ||
        p.stock_out ||
        !p.variants?.some(
          (v: { stock: number | null }) => v.stock && v.stock > 0,
        )
      )
        return "Check CJ cover and available stock.";
    }
    const q =
      target === "delete"
        ? c.from(table).delete()
        : c.from(table).update({ published: target === "published" });
    const result = await q
      .eq("id", id)
      .eq("published", status === "published")
      .select("id")
      .single();
    if (result.error)
      return "Changed or linked to other records. Review individually.";
  }
  return "";
}
export async function POST(req: Request) {
  if (req.headers.get("x-store-action") !== "products-bulk")
    return new Response(null, { status: 403 });
  try {
    const admin = await requireAdmin();
    const parsed = bulkInput.safeParse(await req.json());
    if (!parsed.success)
      return Response.json({ error: "Check your selection." }, { status: 400 });
    const { action, items } = parsed.data;
    const result: { key: string; error: string }[] = [],
      client = db();
    for (let i = 0; i < items.length; i += 5) {
      result.push(
        ...(await Promise.all(
          items
            .slice(i, i + 5)
            .map(async (item) => ({
              key: keyOf(item),
              error: await apply(client, item, action).catch(
                () => "Could not update. Refresh to verify.",
              ),
            })),
        )),
      );
    }
    await AuditLogService.record({
      actorId: admin.userId,
      actorRole: admin.role,
      action: "products.bulk." + action,
      entityType: "products",
      metadata: {
        completed: result.filter((r) => !r.error).map((r) => r.key),
        failed: result.filter((r) => r.error).length,
      },
    });
    return Response.json({ result });
  } catch (e) {
    return Response.json(
      {
        error: isAppError(e)
          ? e.publicMessage
          : "Refresh and review the inventory.",
      },
      { status: isAppError(e) ? e.statusCode : 400 },
    );
  }
}
