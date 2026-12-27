import "server-only";
import { z } from "zod";
import { CJError, unwrapCJ } from "@/lib/cj";

const base = "https://developers.cjdropshipping.com/api2.0/v1/";
type Endpoint =
  | "product/listV2"
  | "product/list"
  | "product/query"
  | "product/stock/getInventoryByPid"
  | "logistic/getAvailableLogistics"
  | "logistic/freightCalculate"
  | "shopping/order/createOrderV3"
  | "shopping/order/getOrderDetail";
type Session = { key: string; value: string; until: number };
type State = { session?: Session; pending?: Promise<Session>; next: number };
const cache = globalThis as typeof globalThis & { ilmCJ?: State };
const state = (cache.ilmCJ ??= { next: 0 });
async function request(
  path: string,
  body?: object,
  token?: string,
): Promise<unknown> {
  // Reserve one slot per second in this web process, including token acquisition.
  const now = Date.now(),
    delay = Math.max(0, state.next - now);
  if (delay > 12000) throw new CJError("CJ is busy. Please try again shortly.");
  state.next = now + delay + 1100;
  if (delay) await new Promise((r) => setTimeout(r, delay));
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "CJ-Access-Token": token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) state.session = undefined;
  if (!response.ok)
    throw new CJError(
      "CJ returned HTTP " +
        response.status +
        ". Check permissions, IP restrictions and request limits.",
    );
  return unwrapCJ(await response.json());
}
async function login(key: string) {
  const raw = await request("authentication/getAccessToken", { apiKey: key });
  const t = z
    .object({
      accessToken: z.string().min(1),
      accessTokenExpiryDate: z.string(),
    })
    .parse(raw);
  const until = Date.parse(t.accessTokenExpiryDate) - 60000;
  if (!(until > Date.now()))
    throw new CJError("CJ token expired. Check the API key.");
  return (state.session = { key, value: t.accessToken, until });
}
export async function cj(
  path: Endpoint,
  params?: Record<string, string>,
  body?: object,
) {
  const key = process.env.CJ_API_KEY?.trim();
  if (!key) throw new CJError("CJ_API_KEY is missing on the web service.");
  const current = state.session;
  const s =
    current?.key === key && current.until > Date.now()
      ? current
      : await (state.pending ??= login(key).finally(() => {
          state.pending = undefined;
        }));
  if (s.key !== key) throw new CJError("CJ configuration changed. Reload.");
  // No automatic retries, especially on order creation.
  return request(
    path + (params ? "?" + new URLSearchParams(params) : ""),
    body,
    s.value,
  );
}
