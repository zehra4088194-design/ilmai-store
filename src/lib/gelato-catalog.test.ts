import test from "node:test";
import assert from "node:assert/strict";
import { loadCatalog, pageSize, parseCatalogs, parseVariants } from "./gelato-catalog";

const good = { catalogUid: "posters", title: "Posters" };
const sample = { productUid: "poster_pf_30x40_4-4", attributes: {
  Orientation: "ver", PaperFormat: "30x40", ProductStatus: "activated",
} };

test("catalogs accept the documented array and preserve usable rows in mixed data", () => {
  assert.deepEqual(parseCatalogs([good]), { catalogs: [good], skipped: 0 });
  assert.deepEqual(parseCatalogs({ data: { catalogs: [
    null, good, good, { catalogUid: "../orders" }, { catalogUid: "cards", title: null },
    { catalogUid: "tees", title: { en: "Shirts" } },
  ] } }), { catalogs: [good, { catalogUid: "cards", title: "cards" }, { catalogUid: "tees", title: "Shirts" }], skipped: 3 });
  assert.throws(() => parseCatalogs({ error: "private" }), /unexpected catalogs/);
  assert.throws(() => parseCatalogs([{}]), /without usable IDs/);
  assert.deepEqual(parseCatalogs([]), { catalogs: [], skipped: 0 });
});

test("Gelato options show print attributes, skip invalid and inactive rows, preserve offsets", () => {
  const entries = [sample, { productUid: "hidden", attributes: { ProductStatus: "deactivated" } },
    { productUid: "bad/id" }, sample, ...Array.from({ length: pageSize - 3 }, (_, i) => ({ productUid: "tee" + i }))];
  const page = parseVariants({ products: entries });
  assert.deepEqual(page.variants[0], { productUid: sample.productUid, label: "ver · 30x40" });
  assert.equal(page.hasMore, true);
  assert.equal(page.skipped, 3);
  assert.equal(page.variants.length, pageSize - 3);
  assert.equal(page.variants.at(-1)?.productUid, "tee25");
  assert.equal(parseVariants({ data: { products: entries.slice(0, pageSize) } }).hasMore, false);
  assert.deepEqual(parseVariants({ products: entries.slice(pageSize) }).variants,
    [{ productUid: "tee26", label: "tee26" }]);
  assert.throws(() => parseVariants({}), /unexpected products/);
});

test("catalog requests use only the Gelato key and fixed read endpoints", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const request: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json(init?.method === "GET" ? [good] : { products: [sample] });
  };
  await loadCatalog(" test:key ", undefined, request);
  await loadCatalog("test:key", { catalog: "posters", offset: 30 }, request);
  const base = "https://product.gelatoapis.com/v3/catalogs";
  assert.equal(calls[0]!.url, base);
  assert.equal(calls[0]!.init?.method, "GET");
  assert.equal(calls[0]!.init?.body, undefined);
  assert.equal(calls[1]!.url, base + "/posters/products:search");
  assert.equal(calls[1]!.init?.method, "POST");
  assert.deepEqual(JSON.parse(String(calls[1]!.init?.body)), { limit: 31, offset: 30 });
  for (const {init} of calls) {
    assert.equal(new Headers(init?.headers).get("X-API-KEY"), "test:key");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
  }
  await assert.rejects(loadCatalog("", undefined, request), /GELATO_API_KEY/);
  await assert.rejects(loadCatalog("test:key", { catalog: "..", offset: 0 }, request), /valid Gelato/);
  assert.equal(calls.length, 2);
});

test("access errors, non-JSON, timeouts and outages are actionable without private data", async () => {
  const secret = "private-test-key";
  for (const status of [401, 403, 404, 429, 500]) {
    await assert.rejects(loadCatalog(secret, undefined, async () => new Response(secret, { status })),
      (e: Error) => e.message.includes("HTTP " + status) && !e.message.includes(secret));
  }
  await assert.rejects(loadCatalog(secret, undefined, async () => new Response(secret)), /did not return JSON/);
  await assert.rejects(loadCatalog(secret, undefined, async () => { throw new DOMException(secret, "TimeoutError"); }), /15 seconds/);
  await assert.rejects(loadCatalog(secret, undefined, async () => { throw new Error(secret); }), /Cannot reach/);
});
