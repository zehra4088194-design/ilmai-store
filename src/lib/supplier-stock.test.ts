import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hhcQuantities,
  hhcRecord,
  gelatoAvailability,
  validQuantity,
} from "./supplier-stock";
const info = {
  id: 44,
  bulky: false,
  images: [],
  skus: {
    "HHC-44-0": { product_id: 44 },
    "HHC-44-1": { product_id: 44, variation_id: 1 },
  },
};
test("HHC matches original IDs regardless of title, order or result position", () => {
  const row = hhcRecord(
    {
      data: [
        { id: 4, quantity: 50 },
        { id: "44", quantity: "0" },
      ],
    },
    44,
  );
  assert.deepEqual(hhcQuantities(row, info, ["HHC-44-0"]), { "HHC-44-0": 0 });
  assert.equal(hhcRecord({ data: [{ id: 44 }, { id: 44 }] }, 44), undefined);
  assert.equal(hhcRecord({ data: [{ id: 43 }] }, 44), undefined);
  assert.equal(
    hhcQuantities({ id: 4, quantity: 23 }, info, ["HHC-44-0"]),
    undefined,
  );
  assert.equal(
    hhcQuantities({ id: 44, quantity: 2 }, info, ["HHC-44-8"]),
    undefined,
  );
});
test("HHC missing stock never becomes zero and disabled or explicitly sold out variants do", () => {
  for (const q of [null, undefined, "", false, "1.9", {}, -2, 9999999999]) {
    assert.equal(validQuantity(q), undefined);
    assert.equal(
      hhcQuantities({ id: 44, quantity: q }, info, ["HHC-44-0"]),
      undefined,
    );
  }
  assert.equal(
    hhcQuantities({ id: 44, quantity: 4 }, info, ["HHC-44-1"]),
    undefined,
  );
  for (const [status, n] of [
    [1, 7],
    [0, 0],
    [true, 7],
    [false, 0],
  ]) {
    assert.deepEqual(
      hhcQuantities(
        { id: 44, variations: [{ id: 1, quantity: "7", status }] },
        info,
        ["HHC-44-1"],
      ),
      { "HHC-44-1": n },
    );
  }
  assert.deepEqual(
    hhcQuantities({ id: 44, stock_status_name: "Out of stock" }, info, [
      "HHC-44-1",
    ]),
    { "HHC-44-1": 0 },
  );
});
test("Gelato requires full negative coverage, leaves untracked and broken replies alone", () => {
  const all = ["US-CA", "SA", "OC", "AS", "UK", "EU", "ROW"].map(
    (stockRegionUid) => ({ stockRegionUid, status: "out-of-stock" }),
  );
  const read = (availability: unknown) =>
    gelatoAvailability({
      productsAvailability: [{ productUid: "A", availability }],
    }).get("A");
  assert.equal(read(all), true);
  assert.equal(read(all.slice(1)), undefined);
  assert.equal(read([all[0], ...all]), undefined);
  assert.equal(read([]), undefined);
  for (const [status, expected] of [
    ["in-stock", false],
    ["not-supported", undefined],
    ["non-stockable", undefined],
    ["out-of-stock-replenishable", true],
  ]) {
    assert.equal(
      read([{ stockRegionUid: "US-CA", status }, ...all.slice(1)]),
      expected,
    );
  }
  assert.throws(() => gelatoAvailability({ error: 500 }));
});
