import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { calculate, breakdown, canSubmit, type PrintOrder } from "./gelato";
import { dollarsToCents, printSpec, printPosition } from "./gelato-design";
import { normalizeArtwork, normalizeBlank } from "./gelato-image";

const spec = printSpec.parse({ version: crypto.randomUUID(), width: 600, height: 400, feeCents: 250 });
const product = {
  id: "item", uid: "poster", markup_cents: 100, title: "Poster",
  preview: "cover", artwork: "original", published: true,
};
const response = { quotes: [{
  products: [{ productUid: "poster", quantity: 1, price: 10, currency: "USD" }],
  shipmentMethods: [{ shipmentMethodUid: "std", name: "Standard", price: 2, currency: "USD" }],
}] };

test("fee is per custom product in USD cents, including a free option", () => {
  assert.equal(dollarsToCents("0.00"), 0);
  assert.equal(dollarsToCents("2.50"), 250);
  for (const value of [null, "", "2.001", "-1", "Infinity", "1e2"])
    assert.ok(Number.isNaN(dollarsToCents(value)));
  for (const values of [{ width: 0 }, {height: 1.2}, {feeCents: -1}, {width:6000,height:6000}])
    assert.equal(printSpec.safeParse({...spec,...values}).success, false);
});

test("only custom orders pay the customization fee, without exposing supplier data or markup", () => {
  const original = calculate(response, product, 280);
  const custom = calculate(response, product, 280, undefined, spec);
  const free = calculate(response, product, 280, undefined, {...spec,feeCents:0});
  assert.equal(original.total, 364000);
  assert.equal(free.total, original.total);
  assert.equal(breakdown(free).customization, 0);
  assert.ok(!("customization" in breakdown(original)));
  assert.deepEqual(breakdown(custom), {
    goods: 308000, freight: 56000, customization: 70000, total: 434000, name: "Standard",
  });
  const order = { state:"paid", environment:"production", tracker:"track_ok", quote:custom } as PrintOrder;
  assert.ok(canSubmit(order, true, custom));
  assert.ok(!canSubmit(order, true, original));
  assert.ok(!canSubmit(order, true, {...custom,design:{...spec,version:crypto.randomUUID()}}));
  assert.ok(!canSubmit(order, true, {...custom,print:custom.print+1}));
  assert.ok(!canSubmit(order, false, custom));
});

test("mockup placement preserves print aspect ratio and stays inside the blank photo", () => {
  assert.deepEqual(printPosition(600,300,{x:50,y:100,size:80}), {width:"80%",height:"40%",left:"10%",top:"60%"});
  assert.deepEqual(printPosition(300,600,{x:100,y:0,size:80}), {width:"40%",height:"80%",left:"60%",top:"0%"});
});

test("only a matching PNG can accompany a custom quote, and embedded metadata is removed", async () => {
  const bytes = await sharp({create:{ width:600,height:400,channels:4,background:"#006644" }})
    .withMetadata().png().toBuffer();
  const file = new File([new Uint8Array(bytes)], "ignored-filename.png", {type:"image/png"});
  const output = await normalizeArtwork(file,spec);
  assert.ok(output);
  const check = await sharp(output).metadata();
  assert.equal(check.width, 600);
  assert.equal(check.height, 400);
  assert.equal(check.exif, undefined);
  assert.equal(await normalizeArtwork(undefined), undefined);
  await assert.rejects(normalizeArtwork(undefined, spec));
  await assert.rejects(normalizeArtwork(file));
  await assert.rejects(normalizeArtwork(file,{...spec,width:601}));
  await assert.rejects(normalizeArtwork(new File(["<svg/>"],"bad.png",{type:"image/png"}),spec));
  await assert.rejects(normalizeBlank(file));
});
