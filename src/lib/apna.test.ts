import test from "node:test";
import assert from "node:assert/strict";
import { apnaDetail, apnaDraft, apnaPage, apnaStock } from "./apna";
import {
  apnaItems,
  readBooking,
  readQuote,
  shippingForApna,
} from "./apna-orders";
import { adminCreateProductSchema } from "../validators/product";
import { shipments, sellerParcel } from "./dispatch";
import type { Order, OrderItem } from "@/types/domain";

const raw = {
  id: 12,
  name: "Test",
  wholesale_price: "1500.25",
  image_url: "products/a.jpg",
  gallery: [{ url: "https://sample.invalid/test.jpg" }, "javascript:alert(1)"],
  variants: [
    { id: 34, name: "Red", stock: 3 },
    { id: 35, wholesale_price: 1490 },
  ],
};
const detail = apnaDetail({ data: { product: raw } }, 12);
const { input, info } = apnaDraft(detail, 200, 150, []);
test("ApnaDropship catalog handles pages and drops unrelated account fields", () => {
  const p = apnaPage(
    { data: { data: [{ ...raw, token: "PRIVATE" }], last_page: 2 } },
    1,
  );
  assert.equal(p.more, true);
  assert.equal(p.products[0]?.priceMinor, 149000);
  assert.ok(!JSON.stringify(p).includes("PRIVATE"));
  assert.throws(() => apnaPage({ error: "not a catalog" }, 1));
});
test("ApnaDropship photos, variants and markup are imported privately as a draft", () => {
  const draft = adminCreateProductSchema.parse(input);
  assert.equal(draft.status, "draft");
  assert.equal(draft.basePriceMinor, 170025);
  assert.equal(draft.deliveryFeeMinor, 15000);
  assert.deepEqual(
    draft.variants.map((v) => [v.sku, v.stockQuantity]),
    [
      ["APNA-12-34", 3],
      ["APNA-12-35", 0],
    ],
  );
  assert.deepEqual(info.images, [
    "https://apnadropshipping.com/storage/products/a.jpg",
    "https://sample.invalid/test.jpg",
  ]);
  assert.deepEqual(info.skus["APNA-12-34"], { product_id: 12, variant_id: 34 });
  assert.equal(
    apnaDraft(apnaDetail({ ...raw, variants: [] }, 12), 0, 0, []).input
      .variants[0]?.sku,
    "APNA-12",
  );
  assert.throws(() => apnaDetail(raw, 11));
  assert.throws(() =>
    apnaDetail({ ...raw, variants: [{ id: 2 }, { id: 2 }] }, 12),
  );
  assert.throws(() =>
    apnaDetail({ ...raw, variants: [{ id: 1, product_id: 99 }] }, 12),
  );
  assert.throws(() =>
    apnaDraft(apnaDetail({ name: "No price", id: 22 }, 22), 0, 0, []),
  );
});
test("Only positive confirmation of stock changes a matched variant", () => {
  const keys = Object.keys(info.skus);
  assert.equal(apnaStock(info, keys, detail), undefined);
  assert.equal(apnaStock(info, ["APNA-12-99"], detail), undefined);
  assert.deepEqual(
    apnaStock(info, keys, apnaDetail({ ...raw, in_stock: false }, 12)),
    { "APNA-12-34": 0, "APNA-12-35": 0 },
  );
  assert.deepEqual(apnaStock(info, ["APNA-12-34"], detail), {
    "APNA-12-34": 3,
  });
});
const money = (amountMinor: number) => ({ currency: "PKR", amountMinor });
function item(id: string): OrderItem {
  return {
    id,
    sku: "APNA-12-34",
    variantId: id,
    productName: "Desk",
    productType: "physical",
    unitPrice: money(100000),
    quantity: 1,
    lineTotal: money(100000),
  };
}
const order: Order = {
  id: "order",
  orderNumber: "IL-001",
  customerEmail: "nobody@example.invalid",
  status: "pending",
  paymentStatus: "pending",
  paymentProvider: "cod",
  fulfillmentStatus: "unfulfilled",
  createdAt: "2026-01-01",
  shippingAddress: {
    fullName: "Customer",
    phone: "+923001234567",
    line1: "Test",
    city: "Lahore",
    country: "PK",
  },
  items: ["ours", "seller", "manual", "dropship"].map(item),
  localVariants: ["ours"],
  sellerLines: { seller: "merchant" },
  apnaVariants: ["dropship"],
  apna: { state: "awaiting_admin", ref: "ILM-order" },
  total: money(380000),
  subtotal: money(400000),
  shipping: money(20000),
  discount: money(40000),
  tax: money(0),
};
const links = { dropship: { product_id: 12, variant_id: 34 } };
test("Only mapped ApnaDropship lines are sent. Matching SKU text alone cannot route a product", () => {
  const payload = apnaItems(order, links);
  assert.deepEqual(payload, {
    due: 90000,
    items: [
      { product_id: 12, variant_id: 34, quantity: 1, selling_price: 900 },
    ],
  });
  assert.deepEqual(
    apnaItems({ ...order, items: order.items.slice().reverse() }, links),
    payload,
  );
  assert.equal(
    shipments(order).reduce((s, g) => s + g.due, 0),
    380000,
  );
  assert.equal(sellerParcel(order, "merchant"), undefined);
  assert.ok(
    sellerParcel(
      { ...order, apna: { state: "booked", ref: "ILM-order" } },
      "merchant",
    ),
  );
  assert.throws(() =>
    apnaItems({ ...order, paymentProvider: "jazzcash" }, links),
  );
  assert.throws(() =>
    apnaItems(order, { dropship: { product_id: 12, variant_id: 21 } }),
  );
  assert.throws(() => apnaItems(order, {}));
  assert.equal(shippingForApna(order).customer_phone, "03001234567");
  assert.throws(() =>
    shippingForApna({ ...order, shippingAddress: undefined }),
  );
});
test("Allocation of a delivery fee over three units preserves the exact COD amount", () => {
  const { items } = apnaItems(
    {
      ...order,
      items: [{ ...item("dropship"), quantity: 3, lineTotal: money(300000) }],
      total: money(320000),
    },
    links,
  );
  assert.equal(
    items.reduce((n, v) => n + v.quantity, 0),
    3,
  );
  assert.equal(
    items.reduce(
      (n, v) => n + v.quantity * Math.round(v.selling_price * 100),
      0,
    ),
    320000,
  );
});
test("Quotes fail closed on unrecognized replies, loss or a different collection amount", () => {
  assert.equal(
    readQuote({ ok: true, data: { estimated_profit: "400", tax: 20 } }, 249000)
      .profit,
    400,
  );
  for (const q of [
    {},
    { profit: -2 },
    { minimum_selling_total: 2500 },
    { profit: 5, cod_amount: 2200 },
    { ok: false, profit: 30 },
  ]) {
    assert.throws(() => readQuote(q, 249000));
  }
});
test("Parcel numbers required even for idempotent duplicate acknowledgements", () => {
  const reply = {
    ok: true,
    duplicate: true,
    parcels: [{ order_number: "AD-1" }, { order_number: "AD-2" }],
  };
  assert.deepEqual(
    readBooking(reply, "ref").map((p) => p.number),
    ["AD-1", "AD-2"],
  );
  assert.throws(() =>
    readBooking({ ...reply, external_order_id: "wrong" }, "ref"),
  );
  assert.throws(() => readBooking({ ...reply, parcels: [] }, "ref"));
  assert.throws(() =>
    readBooking({ ...reply, parcels: [{ order_number: "../" }] }, "ref"),
  );
});
