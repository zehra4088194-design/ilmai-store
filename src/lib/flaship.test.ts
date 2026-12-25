import test from "node:test";
import assert from "node:assert/strict";
import {bookingPayload,bookLocal,flashipConfig} from "./flaship";
import {dispatchRequest,shipments,sellerParcel} from "./dispatch";
import type {Order,OrderItem} from "@/types/domain";

const config=flashipConfig.parse({FLASHIP_API_KEY:"fake-test-key",FLASHIP_PICKUP_ID:"1",FLASHIP_COMPANY:"Example",FLASHIP_SERVICE:"overnight"});
const money=(amountMinor:number)=>({amountMinor,currency:"PKR"});
function line(id:string,amount:number):OrderItem {
  return {id,variantId:id,productName:id,productType:"physical",quantity:1,lineTotal:money(amount),unitPrice:money(amount)};
}
const order:Order={
  id:"example",orderNumber:"IL-TEST",status:"pending",paymentStatus:"pending",paymentProvider:"cod",
  fulfillmentStatus:"unfulfilled",customerEmail:"test@example.invalid",createdAt:"2026-01-01",
  shippingAddress:{country:"PK",fullName:"Test",city:"Lahore",phone:"+92 300 1234567",line1:"Example"},
  localVariants:["shop"],items:[line("shop",100000),line("partner",200000)],
  subtotal:money(300000),discount:money(30000),shipping:money(19900),tax:money(0),total:money(289900)
};
test("third-party and legacy orders cannot generate any booking",()=>{
  for(const localVariants of [[],undefined,["unknown"]]){
    const direct={...order,localVariants};
    assert.equal(shipments(direct)[0]?.mode,"third_party");
    assert.throws(()=>bookingPayload(direct,config,1));
  }
  assert.ok(!dispatchRequest.safeParse({action:"supplier"}).success);
  assert.ok(!dispatchRequest.safeParse({action:"record",mode:"third_party"}).success);
});
test("split COD balances to the penny and only local names and units go to courier",()=>{
  const [shop,partner]=shipments(order);
  assert.ok(shop && partner);
  assert.equal(shop.due,109900);
  assert.equal(partner.due,180000);
  assert.equal(shop.due+partner.due,order.total.amountMinor);
  const body=bookingPayload(order,config,0.5);
  assert.equal(body.codAmount,"1099");
  assert.equal(body.consigneePhone1,"03001234567");
  assert.equal(body.productPieces,"1");
  assert.ok(!JSON.stringify(body).includes("partner"));
});
test("paid orders collect zero and booked or uncertain orders cannot be rebooked",()=>{
  assert.equal(bookingPayload({...order,paymentProvider:"jazzcash"},config,2).codAmount,"0");
  assert.throws(()=>bookingPayload({...order,bookingPending:true},config,1));
  assert.throws(()=>bookingPayload({...order,parcels:{local:{tracking:"T1",carrier:"Test"}}},config,1));
  assert.throws(()=>bookingPayload(order,config,0));
});
test("Flaship request and confirmation are checked using mock transport",async()=>{
  const payload=bookingPayload(order,config,1);
  const result=await bookLocal(payload,config,async(url,init)=>{
    assert.equal(url,"https://partners.flaship.pk/api/integration/bookings/");
    assert.equal(init?.method,"POST");
    assert.equal(new Headers(init?.headers).get("X-API-KEY"),"fake-test-key");
    assert.deepEqual(JSON.parse(String(init?.body)),payload);
    return Response.json({success:true,trackingId:"T1"});
  });
  assert.deepEqual(result,{tracking:"T1",carrier:"Example"});
  await assert.rejects(bookLocal(payload,config,async()=>Response.json({success:false,trackingId:"invalid"})));
  await assert.rejects(bookLocal(payload,config,async()=>Response.json({success:true})));
});

test("seller lines take precedence over shop flags, remain private and cannot be booked by store",()=>{
  const mixed={...order,sellerLines:{shop:"a",partner:"b"}};
  assert.throws(()=>bookingPayload(mixed,config,1));
  assert.equal(sellerParcel(mixed,"stranger"),undefined);
  const mine=sellerParcel(mixed,"a");
  assert.deepEqual(mine?.lines.map(i=>i.title),["shop"]);
  assert.equal(JSON.stringify(mine).includes("partner"),false);
  assert.equal(sellerParcel({...mixed,status:"cancelled"},"a"),undefined);
  assert.equal(sellerParcel({...mixed,paymentProvider:"jazzcash"},"a"),undefined);
  assert.equal(dispatchRequest.safeParse({action:"record",mode:"seller_a",carrier:"A",tracking:"B"}).success,false);
});
test("mixed delivery COD amounts are stable, balanced and exclude sellers from shop booking",()=>{
  const mixed={...order,items:[...order.items,line("s1",35700),line("s2",28200),line("s3",14000)],
    sellerLines:{s1:"b",s2:"a",s3:"b"}};
  const groups=shipments(mixed);
  assert.deepEqual(groups.map(g=>g.mode),["local","third_party","seller_a","seller_b"]);
  assert.equal(groups.reduce((total,g)=>total+g.due,0),order.total.amountMinor);
  assert.deepEqual(groups.map(g=>g.due),shipments({...mixed,items:[...mixed.items].reverse()}).map(g=>g.due));
  assert.equal(bookingPayload(mixed,config,1).productName,"shop × 1");
  assert.equal(sellerParcel(mixed,"b")?.lines.length,2);
});
