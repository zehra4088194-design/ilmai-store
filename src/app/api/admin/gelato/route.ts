import { z } from "zod";
import { savePrintSetting } from "@/services/GelatoDesign";
import { loadCatalog } from "@/lib/gelato-catalog";
import { AuthenticationError, AuthorizationError } from "@/lib/errors";
import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { uid, PrintError } from "@/lib/gelato";
import {
  addProduct,
  replacePreview,
  decide,
  getOrder,
  refresh,
} from "@/services/GelatoService";
export async function POST(req: Request) {
  if (req.headers.get("x-store-action") !== "gelato")
    return new Response(null, { status: 403 });
  try {
    const admin = await requireAdmin();
    if (Number(req.headers.get("content-length")) > 25 * 1024 * 1024)
      throw new PrintError("Upload too large.");
    const form = await req.formData(),
      action = form.get("action");
    if (action === "catalogs" || action === "variants") {
      const query = action === "variants" ? {
        catalog: uid.parse(form.get("catalog")),
        offset: z.coerce.number().int().min(0).max(1000000).parse(form.get("offset")),
      } : undefined;
      return Response.json(await loadCatalog(process.env.GELATO_API_KEY, query));
    }
    if (action === "draft") {
      await addProduct(
        z.string().trim().min(2).max(120).parse(form.get("title")),
        uid.parse(String(form.get("uid") ?? "").trim()),
        Math.round(
          z.coerce.number().min(0).max(10000).parse(form.get("markup")) * 100,
        ),
        form.get("art") as File,
        form.get("preview") as File,
      );
    } else {
      const id = z.string().uuid().parse(form.get("id"));
      if (action === "customize") await savePrintSetting(id, form, admin.userId);
      else if (action === "cover") await replacePreview(id, form.get("preview") as File);
      else if (action === "publish" || action === "hide") {
        const { error } = await db()
          .from("gelato_products")
          .update({ published: action === "publish" })
          .eq("id", id)
          .select("id")
          .single();
        if (error) throw error;
      } else if (action === "refresh") await refresh(await getOrder(id));
      else if (action === "approve" || action === "decline")
        await decide(await getOrder(id), admin.userId, action === "approve");
      else throw new PrintError("Unknown action.");
    }
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof AuthenticationError || e instanceof AuthorizationError)
      return Response.json({ error: "Sign in again with an administrator account." }, { status: e.statusCode });
    if (e instanceof z.ZodError)
      return Response.json({ error: "Check the selected ID and form fields." }, { status: 400 });
    return Response.json(
      {
        error:
          e instanceof PrintError
            ? e.message
            : "Cannot complete Gelato action. Check access, files and configuration.",
      },
      { status: 400 },
    );
  }
}
