import test from "node:test";
import assert from "node:assert/strict";
import {canCollect,pakistaniMobile} from "./cod";
import {collectionMinor,courierReply,supplierReply} from "./dispatch";
import {computeShippingMinor,studyBasketDiscountMinor} from "./pricing";

const product={productType:"physical",quantity:1,deliveryFeeMinor:19900};
test("single-item COD preserves shipping and the three-item discount threshold",()=>{
  assert.equal(canCollect("PKR",[product]),true);
  assert.equal(computeShippingMinor([product],"Lahore"),19900);
  assert.equal(studyBasketDiscountMinor([product],100000),0);
  assert.equal(studyBasketDiscountMinor([{quantity:3}],300000),30000);
});
test("no COD for digital, mixed, empty or USD baskets",()=>{
  assert.equal(canCollect("PKR",[]),false);
  assert.equal(canCollect("USD",[product]),false);
  assert.equal(canCollect("PKR",[product,{...product,unitPrice:{currency:"USD"}}]),false);
  for(const productType of ["notes","app","service","digital","course","test_series"]){
    assert.equal(canCollect("PKR",[product,{productType}]),false);
  }
  assert.ok(canCollect("PKR",[{productType:"book"}]));
});
test("Pakistan phone validation",()=>{
  assert.ok(pakistaniMobile("+92 300 1234567"));
  assert.ok(pakistaniMobile("0300-1234567"));
  assert.ok(!pakistaniMobile("0312"));
  assert.ok(!pakistaniMobile("+1 234 567 8901"));
});
test("courier only collects on COD, in minor units",()=>{
  assert.equal(collectionMinor(false,119900),0);
  assert.equal(collectionMinor(true,119900),119900);
  assert.throws(()=>collectionMinor(true,-1));
});
test("provider confirmation must include real references",()=>{
  assert.ok(!supplierReply.safeParse({reference:" "}).success);
  assert.ok(!courierReply.safeParse({carrier:"X"}).success);
  assert.ok(courierReply.safeParse({carrier:"Local",tracking:"PK123"}).success);
});
