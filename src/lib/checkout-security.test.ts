import test from "node:test";
import assert from "node:assert/strict";
import {forwardedAddress,checkCaptcha} from "./checkout-security";
test("Only the configured proxy boundary supplies an address",()=>{
  const req=new Request("https://example.test",{headers:{"X-Forwarded-For":"untrusted, 192.0.2.10, 192.0.2.11","X-Real-IP":"ignored"}});
  assert.equal(forwardedAddress(req,0),"unknown");
  assert.equal(forwardedAddress(req,1),"192.0.2.11");
  assert.equal(forwardedAddress(req,2),"192.0.2.10");
  assert.equal(forwardedAddress(req,3),"unknown");
});
test("COD requires a successful action and hostname check in production",async()=>{
  assert.equal(await checkCaptcha(null,"checkout",undefined,true),false);
  assert.equal(await checkCaptcha(null,"checkout",undefined,false),true);
  const check=(fn:typeof fetch)=>checkCaptcha("token","checkout","key",true,fn);
  assert.equal(await check(async()=>{throw Error();}),false);
  const ok={success:true,hostname:"ilmai.store",action:"checkout"};
  assert.equal(await check(async()=>Response.json(ok,{status:503})),false);
  for(const bad of [{action:"signup"},{action:undefined},{hostname:undefined},{hostname:"evil.test"},{success:false}])
    assert.equal(await check(async()=>Response.json({...ok,...bad})),false);
  assert.equal(await check(async()=>Response.json(ok)),true);
});
