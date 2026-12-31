import { PrintError, uid } from "./gelato";

export const pageSize = 30;
type Catalog = { catalogUid: string; title: string };
type Variant = { productUid: string; label: string };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function rows(raw: unknown, key: "catalogs" | "products"): unknown[] {
  const data = record(raw).data ?? raw;
  const list = Array.isArray(data) ? data : record(data)[key];
  if (!Array.isArray(list))
    throw new PrintError("Gelato returned an unexpected " + key + " response. Try reloading the catalog.");
  return list;
}

function clean(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

// Validate each row separately. One incomplete entry must not hide other catalogs.
export function parseCatalogs(raw: unknown) {
  const entries = rows(raw, "catalogs");
  const catalogs: Catalog[] = [];
  const seen = new Set<string>();
  for (const row of entries) {
    const { catalogUid, title } = record(row);
    const id = uid.safeParse(clean(catalogUid));
    if (!id.success || seen.has(id.data)) continue;
    seen.add(id.data);
    catalogs.push({
      catalogUid: id.data,
      title: (clean(title) || clean(record(title).en) || id.data).slice(0, 150),
    });
  }
  if (entries.length && !catalogs.length)
    throw new PrintError("Gelato returned catalogs without usable IDs. Check the catalog response format.");
  return { catalogs, skipped: entries.length - catalogs.length };
}

export function parseVariants(raw: unknown) {
  const entries = rows(raw, "products");
  const page = entries.slice(0, pageSize);
  const variants: Variant[] = [];
  const seen = new Set<string>();
  for (const row of page) {
    const item = record(row);
    const id = uid.safeParse(clean(item.productUid));
    const attrs = record(item.attributes);
    const status = clean(attrs.ProductStatus).toLowerCase();
    if (!id.success || seen.has(id.data) || (status && !["activated", "active"].includes(status))) continue;
    seen.add(id.data);
    const details = Object.entries(attrs)
      .filter(([k, v]) => /size|color|format|orientation|material|papertype|style/i.test(k) && clean(v))
      .slice(0, 5)
      .map(([, v]) => clean(v).replaceAll("_", " ").slice(0, 60));
    variants.push({ productUid: id.data, label: details.join(" · ") || id.data });
  }
  // Ask for one extra record. Skipped or unavailable rows still consume an offset.
  return { variants, skipped: page.length - variants.length, hasMore: entries.length > pageSize };
}

// Only this read-only subset is available to the catalog picker. The admin route
// supplies the key on the server. Never pass upstream error bodies to a client.
export async function loadCatalog(
  key: string | undefined,
  query?: { catalog: string; offset: number },
  request: typeof fetch = fetch,
) {
  const token = key?.trim();
  if (!token) throw new PrintError("Set GELATO_API_KEY on the web service and redeploy.");
  if (!/^[!-~]+$/.test(token))
    throw new PrintError("Check GELATO_API_KEY for extra spaces or line breaks.");
  if (query && (!uid.safeParse(query.catalog).success || !Number.isSafeInteger(query.offset) ||
      query.offset < 0 || query.offset > 1000000))
    throw new PrintError("Choose a valid Gelato catalog and page.");
  const endpoint = "https://product.gelatoapis.com/v3/catalogs" +
    (query ? "/" + encodeURIComponent(query.catalog) + "/products:search" : "");
  let raw: unknown;
  try {
    const response = await request(endpoint, {
      method: query ? "POST" : "GET",
      headers: {
        "X-API-KEY": token, Accept: "application/json",
        ...(query ? { "Content-Type": "application/json" } : {}),
      },
      body: query ? JSON.stringify({ limit: pageSize + 1, offset: query.offset }) : undefined,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const status = response.status;
      const message = status === 401 || status === 403
        ? "Check the active GELATO_API_KEY and product API access."
        : status === 429 ? "Rate limit reached. Wait a minute and reload."
        : status === 404 ? "Catalog unavailable. Refresh the catalog list."
        : status >= 500 ? "Service temporarily unavailable. Retry later."
        : "The catalog request was rejected.";
      throw new PrintError("Gelato HTTP " + status + ". " + message);
    }
    raw = await response.json();
  } catch (error) {
    if (error instanceof PrintError) throw error;
    if (error instanceof SyntaxError) throw new PrintError("Gelato did not return JSON. Check the server connection.");
    if (error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name))
      throw new PrintError("Gelato took more than 15 seconds. Retry the catalog.");
    throw new PrintError("Cannot reach product.gelatoapis.com. Check DNS and outbound HTTPS on the web server.");
  }
  return query ? parseVariants(raw) : parseCatalogs(raw);
}
