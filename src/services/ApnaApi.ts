import "server-only";
import { apnaDetail, apnaPage, record, display } from "@/lib/apna";
import { ValidationError } from "@/lib/errors";

export class SupplierRejection extends ValidationError {}

export async function apnaRequest(path: string, body?: unknown) {
  const key = process.env.APNADROPSHIP_API_KEY?.trim();
  if (!key)
    throw new ValidationError(
      "Set APNADROPSHIP_API_KEY on the Store web service, then redeploy.",
    );
  const r = await fetch("https://apnadropshipping.com/api/v1/" + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(18000),
    headers: {
      Authorization: "Bearer " + key,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const errors: Record<number, string> = {
    401: "Check the reseller API key.",
    403: "Check reseller approval and permissions.",
    404: "Product or order was not found.",
    422: "Check stock, variant, courier, phone and break-even price.",
    429: "Rate limit reached. Wait one minute.",
  };
  if (!r.ok) {
    if (errors[r.status])
      throw new SupplierRejection(
        "ApnaDropship (" + r.status + "). " + errors[r.status],
      );
    throw new ValidationError(
      "ApnaDropship temporarily unavailable (" + r.status + ").",
    );
  }
  const payload: unknown = await r.json();
  if (
    !payload ||
    typeof payload !== "object" ||
    record(payload).ok === false ||
    record(payload).success === false
  )
    throw new ValidationError("ApnaDropship did not confirm the request.");
  return payload;
}
export async function apnaConnection() {
  const r = record(await apnaRequest("me"));
  const user = record(r.data ?? r.reseller ?? r.user ?? r);
  const status = display(
    user.status ?? record(user.reseller).status ?? r.status,
  );
  return {
    ok: true,
    status: /^[a-z_ -]{1,30}$/i.test(status) ? status : undefined,
  };
}
export async function searchApna(input: {
  search: string;
  category: string;
  supplier?: number;
  page: number;
}) {
  const params = new URLSearchParams({
    page: String(input.page),
    per_page: "20",
  });
  if (input.search) params.set("q", input.search);
  if (input.category) params.set("category", input.category);
  if (input.supplier) params.set("supplier_id", String(input.supplier));
  return apnaPage(await apnaRequest("products?" + params), input.page);
}
export async function getApnaProduct(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0)
    throw new ValidationError("Invalid product ID.");
  return apnaDetail(await apnaRequest("products/" + id), id);
}
