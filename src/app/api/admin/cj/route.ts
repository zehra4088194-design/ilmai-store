import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { isAppError } from "@/lib/errors";
import { CJError, country, cjId, markup } from "@/lib/cj";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { AuditLogService } from "@/services/AuditLogService";
import {
  searchCJ,
  importCJ,
  editListing,
  setCover,
  stockCJ,
} from "@/services/CJCatalog";

export const maxDuration = 120;
const id = z.string().uuid();
const commands = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("search"),
    keyword: z.string().trim().max(160),
    page: z.number().int().min(1).max(1000),
    origin: country,
  }),
  z.object({ action: z.literal("import"), pid: cjId, origin: country, markup }),
  z.object({
    action: z.literal("edit"),
    id,
    fields: z.object({
      title: z.string().trim().min(1).max(240),
      description: z.string().trim().max(3500),
      markup_cents: markup,
      published: z.boolean(),
    }),
  }),
  z.object({
    action: z.literal("image"),
    id,
    index: z.number().int().min(0).max(29),
  }),
  z.object({ action: z.literal("sync") }),
  z.object({
    action: z.literal("settings"),
    auto_sync: z.boolean(),
    auto_hide: z.boolean(),
  }),
]);
export async function POST(req: Request) {
  if (req.headers.get("x-store-action") !== "cj-admin")
    return new Response(null, { status: 403 });
  try {
    const admin = await requireAdmin();
    const audit = (action: string, entityId?: string) =>
      AuditLogService.record({
        actorId: admin.userId,
        actorRole: admin.role,
        action: "cj." + action,
        entityType: "cj_products",
        entityId,
      });
    if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const length = Number(req.headers.get("content-length"));
      if (!(length > 0 && length <= 4300000))
        throw new CJError("Use a photo up to 4 MB.");
      const data = await req.formData(),
        key = id.parse(data.get("id")),
        file = data.get("file");
      if (!(file instanceof File)) throw new CJError("Choose an image.");
      await setCover(key, file);
      await audit("cover", key);
      return Response.json({ ok: true });
    }
    const a = commands.parse(await req.json());
    if (a.action === "search")
      return Response.json(await searchCJ(a.keyword, a.page, a.origin));
    let key: string | undefined;
    if (a.action === "import")
      key = (await importCJ(a.pid, a.origin, a.markup)) ?? undefined;
    if (a.action === "edit") {
      key = a.id;
      await editListing(key, a.fields);
    }
    if (a.action === "image") {
      key = a.id;
      await setCover(key, null, a.index);
    }
    if (a.action === "sync") {
      const report = await stockCJ(true);
      await audit(a.action);
      return Response.json({ report });
    }
    if (a.action === "settings") {
      const { error } = await db()
        .from("cj_settings")
        .update({ auto_sync: a.auto_sync, auto_hide: a.auto_hide })
        .eq("id", true)
        .select("id")
        .single();
      if (error) throw new CJError("Settings could not be saved.");
    }
    await audit(a.action, key);
    return Response.json({ ok: true, id: key });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof CJError
            ? e.message
            : isAppError(e)
              ? e.publicMessage
              : "Could not complete the CJ request. Check the fields, key and supplier response.",
      },
      { status: isAppError(e) ? e.statusCode : 400 },
    );
  }
}
