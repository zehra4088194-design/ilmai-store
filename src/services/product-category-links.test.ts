import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { saveCategoryLinks } from "./product-category-links";

function setup(fail?: string) {
  const requests: Request[] = [];
  const db = createClient("https://example.invalid", "test", {
    global: { fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return request.method === fail
        ? Response.json({ message: "rejected" }, {status:409})
        : new Response(null, { status: 204 });
    } },
  });
  return { requests, db };
}
const previous = [{ category_id:"keep" }, { category_id:"old" }];
test("category changes only add missing links and remove obsolete links for this product", async () => {
  const { db, requests } = setup();
  await saveCategoryLinks(db, "one", ["keep","new","new"], previous);
  assert.deepEqual(requests.map(r => r.method), ["POST","DELETE"]);
  assert.deepEqual(await requests[0]!.json(), [{product_id:"one",category_id:"new"}]);
  const filters = new URL(requests[1]!.url).searchParams;
  assert.equal(filters.get("product_id"), "eq.one");
  assert.equal(filters.get("category_id"), "in.(old)");
});
test("a rejected category assignment never deletes existing links", async () => {
  const { db, requests } = setup("POST");
  await assert.rejects(saveCategoryLinks(db, "one", ["invalid"], previous), /could not be added/);
  assert.deepEqual(requests.map(r => r.method), ["POST"]);
});
test("unchanged links need no writes and a failed removal is reported", async () => {
  const { db, requests } = setup("DELETE");
  await saveCategoryLinks(db,"one",["old","keep"],previous);
  assert.equal(requests.length,0);
  await assert.rejects(saveCategoryLinks(db, "one", [], previous), /could not be removed/);
});
