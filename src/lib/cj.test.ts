import test from "node:test";
import assert from "node:assert/strict";
import {
  catalog,
  unwrapCJ,
  photo,
  detail,
  inventory,
  updateStock,
  cents,
} from "./cj";
const image = "https://cf.cjdropshipping.com/product/images/watch.jpg";
const variant = {
  pid: "p1",
  vid: "v1",
  variantSku: "WATCH-RED",
  variantKey: "Red",
  variantSellPrice: 3.5,
};
const raw = {
  pid: "p1",
  status: "3",
  productNameEn: "Watch",
  productImageSet: [image],
  bigImage: image,
  description: "<b>Watch</b>",
  variants: [variant],
};
test("CJ supports both success envelopes and rejects non-success payloads", () => {
  for (const key of ["success", "result"])
    assert.equal(unwrapCJ({ code: 200, [key]: true, data: raw }), raw);
  assert.throws(() => unwrapCJ({ code: 200, result: false, data: raw }));
  assert.throws(() => unwrapCJ({ code: 1600200, result: true, data: raw }));
});
test("CJ list V2 supports grouped pages and only trusted photo hosts", () => {
  const p = {
    id: "p1",
    bigImage: image,
    nameEn: "Watch",
    sku: "WATCH",
    sellPrice: "3-5",
  };
  const result = catalog({
    totalPages: 9,
    content: [{ productList: [p, p] }, { productList: [{ ...p, id: "p2" }] }],
  });
  assert.equal(result.items.length, 2);
  assert.equal(result.pages, 9);
  assert.equal(photo("https://cf.cjdropshipping.com.fake.org/a"), "");
  assert.equal(photo("http://cf.cjdropshipping.com/a"), "");
  assert.equal(photo(image), image);
});
test("CJ import matches product and variant identities with USD prices", () => {
  const p = detail(raw, "p1", new Map([["v1", 7]]));
  assert.deepEqual(p.images, [image]);
  assert.equal(p.variants[0]?.stock, 7);
  assert.equal(p.variants[0]?.cost, 350);
  assert.equal(p.description, "Watch");
  assert.throws(() => detail(raw, "p2", new Map()));
  assert.throws(() =>
    detail({ ...raw, variants: [{ ...variant, pid: "p2" }] }, "p1", new Map()),
  );
  assert.throws(() =>
    detail({ ...raw, variants: [variant, variant] }, "p1", new Map()),
  );
  assert.equal(cents("4.001"), 401);
  assert.throws(() => cents("3-5"));
});
test("CJ stock is scoped to the origin and unknown is not a zero", () => {
  const stock = inventory(
    {
      variantInventories: [
        {
          vid: "v1",
          inventory: [
            { countryCode: "US", totalInventory: 5 },
            { countryCode: "CN", totalInventory: "0" },
          ],
        },
      ],
    },
    "CN",
  );
  const v = detail(raw, "p1", new Map([["v1", 9]])).variants;
  assert.equal(updateStock(v, stock, false).stock_out, true);
  assert.equal(updateStock(v, new Map([["v1", 1]]), true).stock_out, false);
  assert.throws(() => updateStock(v, new Map([["v1", null]]), false));
  assert.throws(() =>
    inventory(
      {
        variantInventories: [
          { vid: "v1", inventory: [{ countryCode: "CN", totalInventory: -1 }] },
        ],
      },
      "CN",
    ),
  );
  assert.equal(
    updateStock([...v, { ...v[0]!, vid: "v2" }], stock, false).stock_out,
    false,
  );
});
