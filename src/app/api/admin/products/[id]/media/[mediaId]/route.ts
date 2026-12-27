import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { ProductMediaService } from "@/services/ProductMediaService";

import { ProductService } from "@/services/ProductService";
import { isAppError } from "@/lib/errors";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; mediaId: string }> }) {
  if (request.headers.get("x-store-action") !== "cover") return new Response(null, {status:403});
  try {
    await requireAdmin();
    const { id, mediaId } = await params;
    await ProductService.adminSetCover(id, mediaId);
    return NextResponse.json({ ok: true });
  } catch(e) {
    return NextResponse.json({error:isAppError(e) ? e.publicMessage : "Could not change the cover."},
      {status:isAppError(e) ? e.statusCode : 500});
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string; mediaId: string }> }) {
  await requireAdmin();
  const { id, mediaId } = await params;
  if (!await ProductMediaService.adminDelete(id, mediaId)) return NextResponse.json({ error: "Media not found." }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
