import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { apnaDraft } from "@/lib/apna";
import { isAppError, parseOrThrow, ValidationError } from "@/lib/errors";
import { adminCreateProductSchema } from "@/validators/product";
import { apnaConnection, searchApna, getApnaProduct } from "@/services/ApnaApi";
import { reviewApna, refreshApna } from "@/services/ApnaService";
import { ProductService } from "@/services/ProductService";
import { AuditLogService } from "@/services/AuditLogService";

const positive = z.number().int().positive().safe();
const price = z.number().int().min(0).max(1000000);
const order = { id: z.string().uuid(), courier: positive.optional() };
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check") }),
  z.object({
    action: z.literal("search"),
    search: z.string().trim().max(150),
    category: z.string().trim().max(150),
    supplier: positive.optional(),
    page: positive.max(100000),
  }),
  z.object({
    action: z.literal("import"),
    id: positive,
    margin: price,
    delivery: price,
    categoryIds: z.array(z.string().uuid()).max(20),
  }),
  z.object({ action: z.literal("quote"), ...order }),
  z.object({
    action: z.literal("confirm"),
    ...order,
    revision: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  z.object({ action: z.literal("refresh"), id: order.id }),
  z.object({
    action: z.literal("reconcile"),
    id: order.id,
    numbers: z
      .array(z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/))
      .min(1)
      .max(20),
  }),
]);
async function imported(ids: number[]) {
  const existing: Record<number, string> = {};
  if (!ids.length) return existing;
  const { data, error } = await createSupabaseAdminClient()
    .from("products")
    .select("id,slug,metadata")
    .is("seller_id", null)
    .in(
      "slug",
      ids.map((id) => "apna-" + id),
    );
  if (error) throw new ValidationError("Could not check existing drafts.");
  for (const p of data) {
    const id = p.metadata?.apna?.id;
    if (
      ids.includes(id) &&
      p.slug === "apna-" + id &&
      p.metadata?.fulfillment_mode === "apna"
    )
      existing[id] = p.id;
  }
  return existing;
}
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    if (
      req.headers.get("x-store-action") !== "apna" ||
      !req.headers.get("content-type")?.startsWith("application/json")
    )
      throw new ValidationError("Expected a Store request.");
    const input = parseOrThrow(schema, await req.json().catch(() => null));
    switch (input.action) {
      case "check":
        return Response.json(await apnaConnection());
      case "quote":
        return Response.json(await reviewApna(input.id, input.courier, admin));
      case "confirm":
        return Response.json(
          await reviewApna(input.id, input.courier, admin, input.revision),
        );
      case "refresh":
        return Response.json(await refreshApna(input.id, admin));
      case "reconcile":
        return Response.json(await refreshApna(input.id, admin, input.numbers));
      case "search": {
        const page = await searchApna(input);
        return Response.json({
          ...page,
          existing: await imported(page.products.map((p) => p.id)),
        });
      }
      case "import": {
        const previous = (await imported([input.id]))[input.id];
        if (previous) return Response.json({ id: previous, existing: true });
        const product = await getApnaProduct(input.id);
        const { info, input: draft } = apnaDraft(
          product,
          input.margin,
          input.delivery,
          input.categoryIds,
        );
        const created = await ProductService.adminCreate(
          adminCreateProductSchema.parse(draft),
          undefined,
          undefined,
          info,
        );
        await AuditLogService.record({
          actorId: admin.userId,
          actorRole: admin.role,
          action: "apna.import",
          entityType: "product",
          entityId: created.id,
          metadata: { sourceId: input.id },
        });
        return Response.json(
          {
            id: created.id,
            checkStock: product.options.some((o) => o.stock === undefined),
          },
          { status: 201 },
        );
      }
    }
  } catch (e) {
    if (isAppError(e))
      return Response.json(
        { error: e.publicMessage },
        { status: e.statusCode },
      );
    return Response.json(
      {
        error:
          "ApnaDropship request could not be verified. Refresh before retrying.",
      },
      { status: 502 },
    );
  }
}
