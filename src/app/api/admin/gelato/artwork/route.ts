import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { artworkKey } from "@/services/GelatoDesign";
import { getOrder } from "@/services/GelatoService";
import { StorageService } from "@/services/StorageService";

// Never emit an artwork token in the public page or in a JSON order payload.
export async function GET(request: Request) {
  try {
    await requireAdmin();
    const id = z.string().uuid().parse(new URL(request.url).searchParams.get("id"));
    const order = await getOrder(id);
    if (!order.quote.design || !["paid","sending","submitted","review","closed","declined"].includes(order.state))
      throw Error();
    return new Response(null, { status: 302, headers: {
      "Location": await StorageService.getPrivateFileUrl(artworkKey(id)),
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    } });
  } catch {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
}
