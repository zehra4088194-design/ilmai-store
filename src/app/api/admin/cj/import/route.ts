import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { CJError, country, cjId, markup } from "@/lib/cj";
import { brandKey } from "@/lib/cj-company";
import { preview } from "@/services/CJImport";
import { AuditLogService } from "@/services/AuditLogService";
const source = z.object({
  pid: cjId,
  origin: country,
  brand: z
    .object({ id: brandKey, name: z.string().trim().min(1).max(120) })
    .optional(),
});
const command = z.discriminatedUnion("action", [
  source.extend({ action: z.literal("preview") }),
  source.extend({
    action: z.literal("start"),
    markup,
    category_id: cjId,
    company_id: cjId.nullable(),
    store_category: z.string().uuid().nullable(),
    total: z.number().int().positive(),
  }),
  z.object({
    action: z.enum(["pause", "resume", "stop"]),
    id: z.string().uuid(),
  }),
]);
export async function POST(req: Request) {
  if (req.headers.get("x-store-action") !== "cj-admin")
    return new Response(null, { status: 403 });
  try {
    const admin = await requireAdmin();
    const a = command.parse(await req.json());
    const client = db();
    let id: string;
    if (a.action === "preview" || a.action === "start") {
      const p = await preview(a.pid, a.origin, a.brand);
      if (a.action === "preview")
        return Response.json({
          company_id: p.company_id,
          company: p.company,
          category_id: p.category_id,
          category: p.category,
          total: p.total,
        });
      if (
        p.category_id !== a.category_id ||
        p.company_id !== a.company_id ||
        p.total > a.total
      )
        throw new CJError("Source changed. Preview again.");
      if (a.store_category) {
        const c = await client
          .from("categories")
          .select("id")
          .eq("is_active", true)
          .eq("id", a.store_category)
          .single();
        if (c.error) throw new CJError("Select an active category.");
      }
      const result = await client
        .from("cj_import_jobs")
        .insert({
          ...p,
          created_by: admin.userId,
          markup_cents: a.markup,
          origin: a.origin,
          store_category: a.store_category,
        })
        .select("id")
        .single();
      if (result.error)
        throw new CJError(
          result.error.code === "23505"
            ? "This import is already queued or paused."
            : "Could not queue import.",
        );
      id = result.data.id;
    } else {
      id = a.id;
      const { error } = await client
        .from("cj_import_jobs")
        .update({
          status:
            a.action === "pause"
              ? "paused"
              : a.action === "stop"
                ? "stopped"
                : "queued",
          attempts: 0,
          note: null,
          lease: null,
          locked_until: new Date(0).toISOString(),
        })
        .eq("id", id)
        .in(
          "status",
          a.action === "resume"
            ? ["paused"]
            : a.action === "pause"
              ? ["queued"]
              : ["queued", "paused"],
        )
        .select("id")
        .single();
      if (error) throw new CJError("Import changed. Refresh to check it.");
    }
    await AuditLogService.record({
      actorId: admin.userId,
      actorRole: admin.role,
      entityType: "cj_import",
      entityId: id,
      action: "cj.import." + a.action,
    });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof CJError
            ? e.message
            : "Check CJ access, brand ID and inputs.",
      },
      { status: 400 },
    );
  }
}
