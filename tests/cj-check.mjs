// Run in an isolated node process with node --require tsx/cjs tests/cj-check.mjs
import Module, { createRequire } from "node:module";
import assert from "node:assert/strict";
const fromRoot = createRequire(process.cwd() + "/package.json");
const baseLoad = Module._load;
const variant = {
  vid: "v",
  sku: "SKU",
  name: "Red",
  cost: 250,
  stock: 5,
  image: "red.jpg",
};
const listing = {
  id: "l1",
  pid: "p1",
  origin: "CN",
  markup_cents: 150,
  stock_out: false,
  title: "Red light",
  variants: [
    variant,
    { ...variant, vid: "other", sku: "no", image: "unsupported.jpg" },
  ],
  images: ["red.jpg", "unsupported.jpg"],
  published: true,
};
let row,
  sent = 0,
  lost = false,
  ready = true,
  reachable = true,
  products = [listing],
  reads = 0;
const db = {
  from(table) {
    const match = {},
      q = {
        select() {
          return q;
        },
        eq(k, v) {
          match[k] = v;
          return q;
        },
        is(k, v) {
          return q.eq(k, v);
        },
        update(values) {
          q.values = values;
          return q;
        },
        order() {
          return q;
        },
        range(start, end) {
          assert.equal(table, "cj_products");
          return {
            data: products
              .filter((p) =>
                Object.entries(match).every(([k, v]) => p[k] === v),
              )
              .slice(start, end + 1),
          };
        },
        single() {
          if (table === "cj_settings") return { data: { auto_hide: true } };
          assert.equal(table, "cj_orders");
          if (Object.entries(match).some(([k, v]) => row[k] !== v))
            return { error: true };
          Object.assign(row, q.values);
          return { data: { ...row } };
        },
      };
    return q;
  },
};
async function cj(path, params, body) {
  if (path === "logistic/getAvailableLogistics") {
    reads++;
    assert.deepEqual(Object.keys(body).sort(), [
      "destCountryCode",
      "sku",
      "startCountryCode",
    ]);
    return reachable && body.sku !== "no" && body.destCountryCode === "GB"
      ? [{ logisticsName: "Regular" }]
      : [];
  }
  if (path === "logistic/freightCalculate")
    return [{ logisticName: "Regular", logisticPrice: "1.25" }];
  if (path === "shopping/order/getOrderDetail") {
    assert.equal(params.orderId, row.supplier_id || row.id);
    return {
      orderId: "supplier",
      orderStatus: "SHIPPED",
      orderNum: row.id,
      trackNumber: "track",
    };
  }
  assert.equal(path, "shopping/order/createOrderV3");
  assert.equal(row.state, "sending");
  assert.equal(body.orderNumber, row.id);
  assert.equal(body.payType, undefined);
  sent++;
  if (lost) throw Error("timeout");
  return { orderId: "supplier", orderNumber: row.id };
}
const stubs = {
  "server-only": {},
  "@/lib/supabase/server-admin": { createSupabaseAdminClient: () => db },
  "@/lib/platform-settings/server": {
    getPlatformSettings: async () => ({
      exchangeRate: { mode: "manual", usdToPkr: 280 },
    }),
  },
  "./CJClient": { cj },
  "./CJCatalog": {
    liveItem: async () => listing,
    listing: async () => listing,
    coverUrl: async () => "unsupported.jpg",
  },
  "./InternationalCards": { checkCard: async () => ready },
};
Module._load = function (request, ...args) {
  return Object.hasOwn(stubs, request)
    ? stubs[request]
    : baseLoad.call(this, request, ...args);
};
const { browse } = fromRoot("./src/services/CJDelivery.ts");
const { decideCJ, refreshCJ, cjOrder } = fromRoot("./src/services/CJOrders.ts");
const { costs } = fromRoot("./src/lib/cj-order.ts");
Module._load = baseLoad;
process.env.CJ_PAYMENT_ENV = "production";
process.env.SAFEPAY_SECRET_KEY = "test-only";
const initial = {
  id: "id",
  product: "l1",
  vid: "v",
  buyer: "b",
  quantity: 2,
  recipient: {
    firstName: "Demo",
    lastName: "Person",
    country: "GB",
    postCode: "A123",
    email: "test@example.com",
  },
  environment: "production",
  state: "payment_pending",
  tracker: "track_1",
  supplier_id: null,
  approved_by: null,
  quote: costs(
    [{ logisticName: "Regular", logisticPrice: "1.25" }],
    listing,
    variant,
    2,
    280,
  ),
};
row = { ...initial };
assert.deepEqual((await browse("FR", 0, 0)).items, []);
assert.deepEqual((await browse("FR", 0, 0, listing.id)).items, []);
const catalog = await browse("GB", 0, 0);
assert.equal(catalog.items.length, 1);
assert.equal(catalog.items[0].options.length, 1);
assert(!JSON.stringify(catalog).includes("unsupported"));
assert(!JSON.stringify(catalog).includes("markup_cents"));
assert.equal(reads, 4);
products = [
  {
    ...listing,
    variants: Array.from({ length: 8 }, (_, i) => ({
      ...variant,
      vid: "v" + i,
    })),
  },
  { ...listing, id: "hidden", published: false },
];
const result = await browse("GB", 0, 0);
assert.equal(result.items[0].options.length, 6);
assert.deepEqual(result.next, { offset: 0, index: 6 });
const more = await browse("GB", result.next.offset, result.next.index);
assert.equal(more.items[0].options.length, 2);
assert.equal(more.next, null);
await assert.rejects(cjOrder("id", "other"));
await assert.rejects(decideCJ({ ...row }, "a", true));
await refreshCJ({ ...row });
assert.equal(row.state, "paid");
assert.equal(sent, 0);
const paid = { ...row };
ready = false;
await assert.rejects(decideCJ({ ...row }, "a", true));
ready = true;
reachable = false;
await assert.rejects(decideCJ({ ...row }, "a", true));
reachable = true;
assert.equal(sent, 0);
const results = await Promise.allSettled([
  decideCJ({ ...row }, "a", true),
  decideCJ({ ...row }, "b", true),
]);
assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
assert.equal(row.state, "submitted");
assert.equal(sent, 1);
await assert.rejects(decideCJ(paid, "b", true));
await refreshCJ({ ...row });
assert.equal(row.tracking.codes[0], "track");
row = { ...paid };
lost = true;
await assert.rejects(decideCJ({ ...row }, "a", true));
assert.equal(row.state, "review");
await assert.rejects(decideCJ({ ...row }, "b", true));
await refreshCJ({ ...row }, true);
assert.equal(row.state, "submitted");
row = { ...paid };
await decideCJ({ ...row }, "b", false);
assert.equal(row.state, "declined");
assert.equal(sent, 2);
console.log(
  "PASS mocked CJ services: country isolation, pagination, private orders, no auto-send, payment and route recheck, double approval, timeout, tracking, decline",
);
