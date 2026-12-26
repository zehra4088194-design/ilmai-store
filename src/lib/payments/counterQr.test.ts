import {test} from "node:test";
import assert from "node:assert/strict";
import {counterQr,counterSchema} from "./sellerQr";
import {generatePaymentPayload,verifyCRC} from "./paymentQr";
const input={requestId:crypto.randomUUID(),amount:400,mobile:"+92 300 1088194"};
test("study account accepts number alone with the exact daily JazzCash payload",()=>{
  const now=new Date("2026-12-25T19:30:00Z");
  const qr=counterQr(input,undefined,now);
  assert.equal(qr.payload,generatePaymentPayload(400,now));
  assert.ok(qr.payload.includes("05034000712261220262359"));
  assert.ok(verifyCRC(qr.payload));
});
test("other numbers require their own matching details once and never inherit the study account",()=>{
  const mobile="03001234567",iban="PK53JCMA3003923001234567";
  assert.throws(()=>counterQr({...input,mobile}));
  assert.throws(()=>counterQr({...input,iban}));
  assert.throws(()=>counterQr({...input,mobile,iban:iban.replace("53","54")}));
  const first=counterQr({...input,mobile,iban});
  const saved={mobile,prefix:first.account.slice(0,14)};
  assert.equal(counterQr({...input,mobile},saved).account,iban);
  assert.throws(()=>counterQr({...input,mobile:"03001234568"},saved));
  assert.equal(counterSchema.safeParse({...input,provider:"bank"}).success,false);
});
