import test from "node:test";
import assert from "node:assert/strict";
import {
  calculate,
  canSubmit,
  shipment,
  confirmedPayment,
  recipient,
  breakdown,
  type PrintOrder,
} from "./gelato";

const product = {
  uid: "black_tee",
  markup_cents: 350,
  id: "a",
  title: "Black",
  published: true,
  preview: "preview",
  artwork: "art",
};
const item = {
  productUid: product.uid,
  price: 10.15,
  currency: "USD",
  quantity: 1,
};
const method = {
  name: "Standard",
  shipmentMethodUid: "regular",
  price: 4.1,
  currency: "USD",
};
const raw = {
  quotes: [
    {
      products: [item],
      shipmentMethods: [
        { ...method, price: 9, shipmentMethodUid: "express" },
        method,
      ],
    },
  ],
};
const quote = calculate(raw, product, 280);
const order: PrintOrder = {
  id: "o",
  state: "paid",
  tracker: "track_1",
  supplier_id: null,
  tracking: null,
  buyer: "b",
  product: "a",
  quote,
  environment: "production",
  created_at: new Date().toISOString(),
  recipient: {
    email: "a@example.org",
    country: "US",
    firstName: "a",
    lastName: "b",
    addressLine1: "street",
    postCode: "10001",
    state: "NY",
    city: "NYC",
    phone: "+12125550100",
  },
};
test("Print quote uses USD markup and one shipping method, without leaking costs", () => {
  assert.deepEqual(breakdown(quote), {
    goods: 382200,
    freight: 114800,
    total: 497000,
    name: "Standard",
  });
  assert.equal(calculate(raw, product, 280, "express").delivery, 900);
});
test("Reject mismatched SKU, currency, quantities, split orders, missing method and invalid rate", () => {
  for (const bad of [
    { productUid: "different" },
    { price: -1 },
    { quantity: 2 },
    { currency: "EUR" },
  ])
    assert.throws(() =>
      calculate(
        {
          quotes: [
            { products: [{ ...item, ...bad }], shipmentMethods: [method] },
          ],
        },
        product,
        280,
      ),
    );
  assert.throws(() =>
    calculate({ quotes: raw.quotes.concat(raw.quotes) }, product, 280),
  );
  assert.throws(() => calculate(raw, product, 280, "gone"));
  assert.throws(() => calculate(raw, product, NaN));
});
test("Normalize destination and require state for US", () => {
  assert.equal(
    recipient.parse({ ...order.recipient, country: "us" }).country,
    "US",
  );
  assert.equal(
    recipient.safeParse({ ...order.recipient, state: "" }).success,
    false,
  );
});
test("Only matching Safepay tracker, terminal state, currency and amount count", () => {
  const totals = { base_amount: quote.total, currency: "PKR" };
  const paid = {
    token: "track_1",
    state: "TRACKER_ENDED",
    purchase_totals: totals,
  };
  assert.ok(confirmedPayment(paid, order));
  for (const change of [
    { state: "TRACKER_PENDING" },
    { refunded: true },
    { disputed: true },
    { refunded_amount: 100 },
    { token: "other" },
    { purchase_totals: { ...totals, currency: "USD" } },
    { purchase_totals: { ...totals, base_amount: 1 } },
    { purchase_totals: { ...totals, grand_total: 1 } },
  ])
    assert.ok(!confirmedPayment({ ...paid, ...change }, order));
});
test("Sandbox, unpaid, repeated, ambiguous and higher-cost orders cannot be sent", () => {
  assert.ok(canSubmit(order, true, quote));
  assert.ok(!canSubmit(order, false, quote));
  for (const change of [
    { environment: "sandbox" },
    { state: "payment_pending" },
    { state: "sending" },
    { state: "review" },
    { supplier_id: "exists" },
    { tracker: null },
  ])
    assert.ok(!canSubmit({ ...order, ...change }, true, quote));
  for (const change of [
    { print: quote.print + 1 },
    { total: quote.total + 1 },
    { method: "other" },
  ])
    assert.ok(!canSubmit(order, true, { ...quote, ...change }));
});
test("Tracking belongs to the same supplier and store order", () => {
  const reply = {
    id: "g",
    orderReferenceId: "o",
    fulfillmentStatus: "shipped",
    shipment: { packages: [{ trackingCode: "A" }, { trackingCode: "B" }] },
  };
  assert.deepEqual(shipment(reply, { ...order, supplier_id: "g" }).codes, [
    "A",
    "B",
  ]);
  assert.throws(() => shipment(reply, order));
  assert.throws(() =>
    shipment(reply, { ...order, id: "other", supplier_id: "g" }),
  );
});
