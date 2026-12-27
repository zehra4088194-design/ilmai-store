import test from "node:test";
import assert from "node:assert/strict";
import {catalogPath,profilePath,verifiedProfiles,cityCode,confirmedIds,draft,parcel,productSchema,reference} from "./hhc";
import {adminCreateProductSchema} from "../validators/product";
import {shipments,sellerParcel} from "./dispatch";
import {bookingPayload} from "./flaship";
import type {Order,OrderItem} from "@/types/domain";

const money=(amountMinor:number)=>({currency:"PKR",amountMinor});
function line(id:string):OrderItem{
  return {id,variantId:id,productName:id,productType:"physical",unitPrice:money(100000),quantity:1,lineTotal:money(100000)};
}
const order:Order={
  id:"08a02145-0a0e-4501-b837-18c4930a3112",orderNumber:"IL-2026-000001",status:"pending",
  paymentStatus:"pending",fulfillmentStatus:"unfulfilled",paymentProvider:"cod",
  shippingAddress:{fullName:"Test",line1:"Example",city:"Lahore",country:"PK",phone:"03001234567"},
  customerEmail:"test@example.invalid",createdAt:"2026-01-01",items:["own","seller","manual","supplier"].map(line),
  localVariants:["own"],sellerLines:{seller:"account"},hhcVariants:["supplier"],
  total:money(380000),subtotal:money(400000),shipping:money(20000),discount:money(40000),tax:money(0)
};
const links={supplier:{product_id:10,variation_id:20}};
test("Only mapped HHC items enter the API and each COD rupee is allocated once",()=>{
  const expected={products:[{product_id:10,variation_id:20,quantity:1}],sell_price:900};
  assert.deepEqual(parcel(order,links),expected);
  assert.deepEqual(parcel({...order,items:[...order.items].reverse()},links),expected);
  assert.equal(shipments(order).reduce((s,g)=>s+g.due,0),order.total.amountMinor);
  assert.equal(bookingPayload(order,{FLASHIP_COMPANY:"tcs",FLASHIP_SERVICE:"overnight",FLASHIP_PICKUP_ID:"1",FLASHIP_API_KEY:"test"},1).productName,"own × 1");
  assert.deepEqual(sellerParcel(order,"account")?.lines.map(x=>x.title),["seller"]);
});
test("Legacy, seller and local orders stay outside HHC even with conflicting flags",()=>{
  assert.equal(parcel({...order,hhcVariants:undefined},links),undefined);
  assert.equal(parcel({...order,hhcVariants:["seller","own"]},links),undefined);
  assert.throws(()=>parcel(order,{}));
  assert.throws(()=>parcel({...order,status:"cancelled"},links));
  assert.throws(()=>parcel({...order,paymentProvider:"jazzcash"},links));
});
test("HHC-only checkout collects full discounted COD including delivery",()=>{
  assert.equal(parcel({...order,items:[line("supplier")],total:money(120000)},links)?.sell_price,1200);
});
test("Import builds physical PKR drafts with variant stock, stable SKUs and no disabled options",()=>{
  const p=productSchema.parse({id:22,name:"Test",type:"variable",description:"<b>Test</b>",product_thumbnail:"https://example.com/image.jpg",
    variations:[{id:1,name:"Blue",status:1,quantity:8,sale_price:"120.00"},{id:2,status:0,quantity:10}]});
  const result=draft(p,50,200,false);
  const input=adminCreateProductSchema.parse(result.input);
  assert.equal(input.status,"draft");
  assert.equal(input.description,"Test");
  assert.equal(input.deliveryFeeMinor,20000);
  assert.equal(input.variants.length,1);
  assert.equal(input.variants[0]?.stockQuantity,8);
  assert.equal(input.variants[0]?.priceMinor,17000);
  assert.deepEqual(result.info.skus["HHC-22-1"],{product_id:22,variation_id:1});
  assert.throws(()=>draft({...p,variations:[]},0,0,false));
});
test("Simple products omit variation ID and zero-stock imports fail closed",()=>{
  const p=productSchema.parse({id:9,type:"simple",name:"Pen",quantity:4,wholesalePrice:"250"});
  assert.deepEqual(draft(p,25,0,false).info.skus["HHC-9-0"],{product_id:9});
  assert.throws(()=>draft({...p,quantity:0},25,0,false));
});
test("Match exact city only and validate booking confirmation",()=>{
  const cities=[{id:"1-2",cityName:"Lahore Cantt-Trax"},{id:"2-105",cityName:"Lahore-Trax"}];
  assert.equal(cityCode(cities," lahore "),"2-105");
  assert.throws(()=>cityCode(cities,"Lah"));
  const ref=reference(order.id);
  assert.equal(ref.length,12);
  assert.deepEqual(confirmedIds([{id:1,order_ref_id:ref+"-1"},{id:2,order_ref_id:ref+"-2"}],ref),[1,2]);
  assert.throws(()=>confirmedIds({id:1,order_ref_id:"other"},ref));
  assert.throws(()=>confirmedIds({success:true},ref));
});

test("Markaz SKUs stay manual in mixed COD orders",()=>{
  const sku="MKZ-123-456";
  const mixed={...order,markazSkus:[sku],items:[...order.items,{...line("mkz"),sku}]};
  const groups=shipments(mixed);
  assert.deepEqual(groups.find(g=>g.mode==="markaz")?.items.map(i=>i.sku),[sku]);
  assert.equal(groups.reduce((s,g)=>s+g.due,0),order.total.amountMinor);
  assert.deepEqual(parcel(mixed,links)?.products,[{product_id:10,variation_id:20,quantity:1}]);
  assert.equal(bookingPayload(mixed,{FLASHIP_COMPANY:"tcs",FLASHIP_SERVICE:"overnight",FLASHIP_PICKUP_ID:"1",FLASHIP_API_KEY:"test"},1).productName,"own × 1");
});

test("A mixed COD order cannot be dispatched by sellers before admin confirmation",()=>{
  assert.equal(sellerParcel({...order,hhc:{state:"awaiting_admin",ref:"R"}},"account"),undefined);
  assert.ok(sellerParcel({...order,hhc:{state:"booked",ref:"R"}},"account"));
});

test("HHC reads omit optional boolean filters and encode search terms",()=>{
  assert.equal(catalogPath("watches",1),"products?search=watches&page=1&paginate=20");
  assert.equal(catalogPath("  ",2),"products?page=2&paginate=20");
  assert.equal(catalogPath("A&B",3),"products?search=A%26B&page=3&paginate=20");
  assert.equal(profilePath,"businessProfiles?paginate=100");
});
test("HHC profiles exclude unverified and explicitly inactive entries",()=>{
  const p={id:1,bpName:"Store",isVerified:"1"};
  assert.deepEqual(verifiedProfiles({data:[p,{...p,id:2,isVerified:"0"},
    {...p,id:3,bpActive:false},{...p,id:4,bp_active:0}]}).map(x=>x.id),[1]);
});
test("Disabled variations with zero prices cannot hide an enabled option or leak images",()=>{
  const product=productSchema.parse({id:3,name:"Watch",type:"variable",variations:[
    {id:4,status:"1",sale_price:200},{id:5,status:0,sale_price:0,product_thumbnail:"https://example.org/disabled.jpg"}
  ]});
  assert.deepEqual(product.variations?.map(v=>v.id),[4]);
});
