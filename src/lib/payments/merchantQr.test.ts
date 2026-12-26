import {test} from "node:test";
import assert from "node:assert/strict";
import {crc16CCITT} from "./paymentQr";
import {prepareQr} from "./sellerQr";
import {readBusinessQr} from "./merchantQr";

const iban="PK19JCMA0000000000000123";
const field=(tag:string,v:string)=>tag+String(v.length).padStart(2,"0")+v;
const rail=field("00","3c336cd90c864749894fd482cc807792")+field("01","TESTBANK")+field("02",iban);
function fixture(amount="400.00",extra=""){
  const data="000201010212"+field("28",rail)+"520473725802PK5904Test6004City"+
    field("54",amount)+"5303586"+field("62","0104DEMO")+extra+"6304";
  return data+crc16CCITT(data);
}
const request={provider:"jazzcash" as const,iban,requestId:crypto.randomUUID(),amount:400,businessPayload:fixture()};
test("merchant QR keeps all issued identifiers, amounts and references intact",()=>{
  const qr=prepareQr(request);
  assert.equal(qr.payload,request.businessPayload);
  assert.equal(qr.merchant,"Test");
  assert.equal(qr.account,iban);
  assert.equal(qr.kind,"jazzcash");
});
test("business QR rejects mismatched routing or amount before metering",()=>{
  assert.throws(()=>prepareQr({...request,provider:"easypaisa"}));
  assert.throws(()=>prepareQr({...request,amount:401}));
  assert.throws(()=>prepareQr({...request,iban:"PK97HABB0000000000000123"}));
});
test("reject tampering, conflicting totals, unsupported fractions and truncated tags",()=>{
  for(const payload of [fixture().replace("Test","Fake"),fixture("400.00","540210"),fixture("400.50"),fixture("400","8199bad"),"https://example.com"]){
    assert.throws(()=>readBusinessQr(payload));
  }
});
