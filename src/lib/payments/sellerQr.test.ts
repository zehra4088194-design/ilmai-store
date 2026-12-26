import {test} from "node:test";
import assert from "node:assert/strict";
import {prepareQr,validateIban,sellerQrSchema} from "./sellerQr";
import {DEFAULT_JAZZCASH_MERCHANT_ID,verifyCRC} from "./paymentQr";
import {planFields,planSchema} from "../seller-plan";

const base={amount:500,requestId:crypto.randomUUID()};
test("Raast QR uses the actual IBAN, correct TLV lengths and CRC",()=>{
  const qr=prepareQr({...base,provider:"bank",iban:DEFAULT_JAZZCASH_MERCHANT_ID.toLowerCase()});
  assert.equal(qr.payload.slice(0,-4),"0002020102120202300424"+DEFAULT_JAZZCASH_MERCHANT_ID+"05035001004");
  assert.ok(verifyCRC(qr.payload));
  assert.throws(()=>validateIban(DEFAULT_JAZZCASH_MERCHANT_ID.replace("53","54")));
  assert.throws(()=>prepareQr({...base,provider:"bank",bank:"HABB",iban:DEFAULT_JAZZCASH_MERCHANT_ID}));
  assert.throws(()=>prepareQr({...base,provider:"bank"}));
});
test("number-only wallet QR never invents an IBAN for other accounts",()=>{
  for(const provider of ["easypaisa","jazzcash"] as const){
    const result=prepareQr({...base,provider,mobile:"+92 300 0000000"});
    assert.equal(result.kind,"details");
    assert.ok(result.payload.includes("03000000000"));
    assert.ok(!result.payload.includes(DEFAULT_JAZZCASH_MERCHANT_ID));
    assert.throws(()=>prepareQr({...base,provider,mobile:"123"}));
  }
  assert.equal(prepareQr({...base,provider:"jazzcash",mobile:"0"+DEFAULT_JAZZCASH_MERCHANT_ID.slice(-10)}).kind,"jazzcash");
  assert.equal(sellerQrSchema.safeParse({...base,amount:0,provider:"bank"}).success,false);
});
test("Pakistan calendar month clamps Jan 31 to Feb end and leap-year annual expiry",()=>{
  const monthly=planFields({term:"month",limit:10,scope:"seller"},new Date("2026-01-30T20:00:00Z"));
  assert.equal(monthly.qr_expires_at,"2026-02-27T20:00:00.000Z");
  assert.equal(monthly.seller_expires_at,monthly.qr_expires_at);
  const yearly=planFields({term:"year",limit:null,scope:"qr"},new Date("2024-02-29T10:00:00Z"));
  assert.equal(yearly.qr_expires_at,"2025-02-28T10:00:00.000Z");
  assert.equal(yearly.seller_expires_at,null);
});
test("plan supports QR disabled, unlimited and explicit durations",()=>{
  assert.equal(planFields({term:"unlimited",limit:0,scope:"qr"}).qr_limit,0);
  assert.equal(planFields({term:"unlimited",limit:null,scope:"seller"}).qr_expires_at,null);
  assert.equal(planSchema.safeParse({term:"days",scope:"qr",limit:null}).success,false);
  assert.equal(planSchema.safeParse({term:"month",scope:"seller",limit:-1}).success,false);
  assert.equal(planFields({term:"days",days:5,scope:"qr",limit:100},new Date(0)).qr_expires_at,"1970-01-06T00:00:00.000Z");
});
