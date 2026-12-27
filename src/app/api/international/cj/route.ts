import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getClientAddress, rateLimiter } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/recaptcha";
import { requireAdmin } from "@/lib/auth/admin";
import { CJError, country, cjId } from "@/lib/cj";
import { address, countryName } from "@/lib/cj-order";
import { browse } from "@/services/CJDelivery";
import {
  cjEnv,
  cjEstimate,
  cjCheckout,
  cjOrder,
  refreshCJ,
  cjReady,
} from "@/services/CJOrders";

export const maxDuration = 120;
const id = z.string().uuid();
const cursor = z.number().int().min(0).max(10000000).default(0);
const actions = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("browse"),
    destination: country.refine((c) => !!countryName(c)),
    offset: cursor,
    index: cursor,
    item: id.optional(),
  }),
  z.object({
    action: z.literal("quote"),
    id,
    vid: cjId,
    quantity: z.number().int().min(1).max(10),
    address,
  }),
  z.object({ action: z.literal("refresh"), id }),
  z.object({
    action: z.literal("pay"),
    id,
    turnstileToken: z.string().max(4096).optional(),
  }),
]);
export async function POST(req: Request) {
  if (req.headers.get("x-store-action") !== "cj")
    return new Response(null, { status: 403 });
  try {
    if (
      !(await rateLimiter.check("cj-ip:" + getClientAddress(req), 45, 60))
        .allowed
    )
      throw new CJError("Please wait a minute.");
    const parsed = actions.safeParse(await req.json());
    if (!parsed.success)
      throw new CJError(
        "Check the destination, address and phone number with international dialling code.",
      );
    const a = parsed.data;
    if (a.action === "browse")
      return Response.json(
        await browse(a.destination, a.offset, a.index, a.item),
        { headers: { "Cache-Control": "private, no-store" } },
      );
    const {
      data: { user },
    } = await (await createSupabaseServerClient()).auth.getUser();
    if (!user?.email || !user.email_confirmed_at)
      throw new CJError("Sign in with a verified email first.");
    if (!(await rateLimiter.check("cj:" + user.id, 12, 60)).allowed)
      throw new CJError("Please wait a minute.");
    if (a.action === "refresh") {
      await refreshCJ(await cjOrder(a.id, user.id));
      return Response.json({ ok: true });
    }
    if (!cjReady()) throw new CJError("International checkout is unavailable.");
    if (cjEnv() !== "production") await requireAdmin();
    if (a.action === "quote")
      return Response.json(
        await cjEstimate(user.id, a.id, a.vid, a.quantity, {
          ...a.address,
          email: user.email,
        }),
      );
    if (!(await verifyTurnstile(a.turnstileToken, "checkout")))
      throw new CJError("Verification failed. Please try again.");
    return Response.json({
      url: await cjCheckout(await cjOrder(a.id, user.id)),
    });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof CJError
            ? e.message
            : "We could not verify availability. Please try again later.",
      },
      { status: 400 },
    );
  }
}
