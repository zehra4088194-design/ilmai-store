import { z } from "zod";
import { recipient, PrintError, breakdown } from "@/lib/gelato";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getClientAddress, rateLimiter } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/recaptcha";
import {
  checkout,
  estimate,
  getOrder,
  refresh,
  environment,
} from "@/services/GelatoService";
import { requireAdmin } from "@/lib/auth/admin";
export async function POST(req: Request) {
  if (req.headers.get("x-store-action") !== "gelato")
    return new Response(null, { status: 403 });
  try {
    const {
      data: { user },
    } = await (await createSupabaseServerClient()).auth.getUser();
    if (!user?.email || !user.email_confirmed_at)
      throw new PrintError("Sign in with a verified email first.");
    if (
      !(await rateLimiter.check("print:" + user.id, 15, 60)).allowed ||
      !(await rateLimiter.check("print-ip:" + getClientAddress(req), 50, 60))
        .allowed
    )
      throw new PrintError("Please wait a minute.");
    const body = await req.json(),
      id = z.string().uuid().parse(body.id);
    if (body.action === "refresh") {
      await refresh(await getOrder(id, user.id));
      return Response.json({ ok: true });
    }
    if (body.action === "quote") {
      const address = recipient.safeParse(body.address);
      if (!address.success)
        throw new PrintError(
          "Check your address, country code and international phone number.",
        );
      const result = await estimate(user.id, id, {
        ...address.data,
        email: user.email,
      });
      return Response.json({ id: result.id, ...breakdown(result.costs) });
    }
    if (body.action === "pay") {
      if (environment() !== "production") await requireAdmin();
      if (!(await verifyTurnstile(body.turnstileToken, "checkout")))
        throw new PrintError("Verification failed. Please retry.");
      return Response.json({
        url: await checkout(await getOrder(id, user.id)),
      });
    }
    throw new PrintError("Unknown action.");
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof PrintError
            ? e.message
            : "Checkout unavailable. Please contact the store.",
      },
      { status: 400 },
    );
  }
}
