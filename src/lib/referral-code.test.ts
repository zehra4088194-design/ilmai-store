import test from "node:test";
import assert from "node:assert/strict";
import {createClient} from "@supabase/supabase-js";
import {ensureReferralCode} from "./referral-code";

function fixture(mode="ok"){
  let code="",writes=0;
  const reads=new Set<AbortSignal>();
  const db=createClient("https://example.test","test",{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:async(url,init)=>{
      if(init?.method==="POST"){
        writes++;
        assert.match(String(init.headers && new Headers(init.headers).get("prefer")),/resolution=ignore-duplicates/);
        assert.equal(new URL(String(url)).searchParams.get("on_conflict"),"user_id");
        if(mode==="collision"&&writes===1)return Response.json({code:"23505"},{status:409});
        if(code)return Response.json([]);
        code=JSON.parse(String(init.body)).code;
        return Response.json([{code}],{status:201});
      }
      if(mode==="error")return Response.json({message:"read failed"},{status:403});
      assert.ok(init?.signal);
      reads.add(init.signal);
      return Response.json(code?[{code}]:[]);
    }}
  });
  return {get:()=>ensureReferralCode(db,"buyer"),stats:()=>({writes,reads:reads.size,code})};
}
test("parallel buyer page requests return the same referral without overwriting",async()=>{
  const f=fixture();
  const codes=await Promise.all([f.get(),f.get()]);
  assert.equal(codes[0],codes[1]);
  assert.match(codes[0],/^[A-F0-9]{6}$/);
  assert.deepEqual(f.stats(),{writes:2,reads:3,code:codes[0]});
  assert.equal(await f.get(),codes[0]);
  assert.equal(f.stats().writes,2);
});
test("retry when a different buyer already owns the random code",async()=>{
  const f=fixture("collision");
  assert.equal(await f.get(),f.stats().code);
  assert.equal(f.stats().writes,2);
});
test("failed reads never trigger writes",async()=>{
  const f=fixture("error");
  await assert.rejects(f.get(),/read failed/);
  assert.equal(f.stats().writes,0);
});
