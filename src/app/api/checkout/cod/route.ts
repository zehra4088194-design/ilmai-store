import { NextRequest, NextResponse } from "next/server";
import { OrderService } from "@/services/OrderService";
import { checkoutSchema } from "@/validators/commerce";
import { ValidationError, isAppError, parseOrThrow } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getClientAddress, rateLimiter } from "@/lib/rate-limit";
import { orderAccessCookieName } from "@/services/OrderAccessService";
import { verifyRecaptcha } from "@/lib/recaptcha";

export async function POST(request: NextRequest) {
  try {
    const rate = await rateLimiter.check(`cod-checkout:${getClientAddress(request)}`, 10, 60);
    if (!rate.allowed) return NextResponse.json({ error: "Too many checkout attempts. Please try again shortly." }, { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((rate.resetAt.getTime() - Date.now()) / 1000))) } });
    const body = parseOrThrow(checkoutSchema, await request.json());
    if (!await verifyRecaptcha(body.recaptchaToken, "checkout")) throw new ValidationError("Verification failed — please try again.");

    const key = request.headers.get("idempotency-key");
    if (!key || !/^[a-f0-9-]{36}$/i.test(key)) throw new ValidationError("Missing checkout reference.");
    const order = await OrderService.createFromCart(body, { paymentMethod:"cod", idempotencyKey:"cod:"+key });
    const response = NextResponse.json({ orderId:order.id, orderNumber:order.orderNumber });
    if (order.guestAccessToken) response.cookies.set({ name: orderAccessCookieName(order.id), value: order.guestAccessToken, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 30, path: "/" });
    return response;
  } catch (err) {
    if (isAppError(err)) return NextResponse.json({ error: err.publicMessage }, { status: err.statusCode });
    logger.error("POST /api/checkout/cod failed", { error: String(err) });
    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
