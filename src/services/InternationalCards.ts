import "server-only";
import { z } from "zod";
import { confirmedPayment, PrintError } from "@/lib/gelato";
type Env = "production" | "sandbox";
type CardOrder = {
  id: string;
  quote: { total: number };
  tracker: string | null;
};
async function json(
  url: string,
  headers: Record<string, string>,
  body?: unknown,
) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { ...headers, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new PrintError(
      "Safepay" +
        " returned HTTP " +
        response.status +
        ". Check configuration and request details.",
    );
  return response.json();
}
// Safepay v3, Passport v2 and Reporter. Never accept payment state from a browser.
function api(env: Env) {
  return env === "production"
    ? "https://api.getsafepay.com"
    : "https://sandbox.api.getsafepay.com";
}
function auth() {
  return { "x-sfpy-merchant-secret": process.env.SAFEPAY_SECRET_KEY!.trim() };
}
export async function initializeCard(
  o: CardOrder,
  env: Env,
  returnPath: "/international" | "/international/cj",
) {
  const init = await json(api(env) + "/order/payments/v3/", auth(), {
    merchant_api_key: process.env.SAFEPAY_API_KEY!.trim(),
    intent: "CYBERSOURCE",
    mode: "payment",
    currency: "PKR",
    amount: o.quote.total,
  });
  const t = z
    .object({
      token: z.string().regex(/^track_[\w-]+$/),
      checkout_secret: z.string().min(1),
    })
    .parse(init.data?.tracker);
  const pass = await json(
    api(env) + "/order/passport/v2/token",
    { "x-sfpy-checkout-secret": t.checkout_secret },
    { tracker: t.token, purpose: "checkout" },
  );
  if (pass.data?.tracker !== t.token || !pass.data?.token)
    throw new PrintError("Checkout authorization failed.");
  const back = new URL(
    returnPath,
    process.env.NEXT_PUBLIC_STORE_URL || "https://ilmai.store",
  ).href;
  const params = new URLSearchParams({
    environment: env,
    tbt: pass.data.token,
    tracker: t.token,
    source: "hosted",
    order_id: o.id,
    cancel_url: back,
    redirect_url: back + "?order=" + o.id,
  });
  const url =
    (env === "production" ? "https://getsafepay.com" : api(env)) +
    "/embedded/?" +
    params;
  return { url, token: t.token };
}
export async function checkCard(o: CardOrder, env: Env) {
  if (!o.tracker) return false;
  const result = await json(
    api(env) + "/reporter/api/v1/payments/" + encodeURIComponent(o.tracker),
    auth(),
  );
  return confirmedPayment(result.data?.tracker ?? result.data, o);
}
