import test from "node:test";
import assert from "node:assert/strict";
import type { Listing } from "./cj";
import {
  address,
  countryName,
  costs,
  allowSend,
  orderPayload,
  preflight,
  createdCJ,
  trackCJ,
  freshOption,
  type CJOrder,
} from "./cj-order";
const v = {
  vid: "variant-1",
  sku: "red",
  name: "Red",
  image: "",
  cost: 250,
  stock: 3,
};
const p: Listing = {
  id: "listing",
  pid: "product",
  origin: "CN",
  published: true,
  stock_out: false,
  variants: [v],
  title: "Light",
  markup_cents: 150,
  images: [],
  cover: null,
  description: "",
  checked_at: "",
  created_at: "",
};
const routes = [
  { logisticName: "Fast", logisticPrice: 6 },
  { logisticName: "Regular", logisticPrice: "1.25", logisticAging: "7-10" },
];
const quote = costs(routes, p, v, 2, 280);
const o: CJOrder = {
  id: "order",
  product: p.id,
  vid: v.vid,
  buyer: "customer",
  quantity: 2,
  recipient: {
    firstName: "Test",
    lastName: "Person",
    addressLine1: "Sample Road",
    city: "London",
    country: "GB",
    phone: "+441234567890",
    postCode: "SW1A 1AA",
    state: "",
    email: "test@example.com",
  },
  state: "paid",
  environment: "production",
  paid_at: "now",
  created_at: "now",
  tracker: "track_1",
  approved_by: null,
  supplier_id: null,
  tracking: null,
  quote,
};
test("country and stock checks reject invalid destinations, changed SKUs and unavailable variants", () => {
  assert.equal(countryName("GB"), "United Kingdom");
  for (const code of ["UK", "EU", "ZZ", "ZZZ", "US/", ""])
    assert.equal(
      address.safeParse({ ...o.recipient, country: code }).success,
      false,
    );
  assert.equal(address.safeParse(o.recipient).success, true);
  assert.equal(freshOption(p, [v], v.vid, 2).stock, 3);
  for (const fields of [
    { sku: "blue" },
    { stock: null },
    { stock: 1 },
    { vid: "other" },
  ])
    assert.throws(() => freshOption(p, [{ ...v, ...fields }], v.vid, 2));
  assert.throws(() => freshOption({ ...p, published: false }, [v], v.vid, 1));
});
test("a destination needs a matching freight quote and all charges use minor units", () => {
  assert.equal(quote.total, 259000);
  assert.equal(quote.name, "Regular");
  assert.equal(quote.goods, 224000);
  assert.equal(quote.freight, 35000);
  assert.throws(() => costs([], p, v, 1, 280));
  assert.throws(() => costs(routes, p, v, 1, 0));
  assert.throws(() => costs(routes, p, v, 1, 280, "Removed"));
  assert.throws(() => preflight(o, costs(routes, p, v, 2, 280, "Fast")));
  for (const change of [
    { shipping: 200 },
    { total: 260000 },
    { sku: "blue" },
    { origin: "US" },
    { pid: "wrong" },
  ])
    assert.throws(() => preflight(o, { ...quote, ...change }));
});
test("only unclaimed live paid CJ orders are eligible, with no supplier auto-payment", () => {
  assert.equal(allowSend(o, "production"), true);
  assert.equal(allowSend(o, "sandbox"), false);
  for (const change of [
    { state: "quoted" },
    { state: "payment_pending" },
    { state: "review" },
    { state: "sending" },
    { environment: "sandbox" },
    { supplier_id: "existing" },
    { approved_by: "admin" },
    { tracker: null },
    { paid_at: null },
  ])
    assert.equal(allowSend({ ...o, ...change }, "production"), false);
  const payload = orderPayload(o);
  assert.equal("payType" in payload, false);
  assert.equal(payload.orderNumber, o.id);
  assert.equal(payload.shippingCountryCode, "GB");
  assert.deepEqual(payload.products, [
    { vid: o.vid, storeLineItemId: o.id, quantity: 2 },
  ]);
});
test("creation and reconciliation require the exact order reference", () => {
  const r = {
    orderId: "cj-1",
    orderNumber: o.id,
    orderStatus: "SHIPPED",
    trackNumber: "t-2",
  };
  assert.equal(createdCJ(r, o.id), "cj-1");
  assert.throws(() => createdCJ(r, "wrong"));
  assert.throws(() => createdCJ({ ...r, logisticsMiss: true }, o.id));
  assert.throws(() => trackCJ({ ...r, orderNumber: null }, o));
  assert.throws(() => trackCJ(r, { ...o, supplier_id: "other" }));
  assert.deepEqual(trackCJ(r, o).tracking.codes, ["t-2"]);
});
