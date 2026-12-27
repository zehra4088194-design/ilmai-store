import test from "node:test";
import assert from "node:assert/strict";
import {safeStorePath} from "./store-path";
test("Auth routes reject external and control-containing decoded next paths",()=>{
  for(const encoded of ["/%5Cevil.com","/%09/evil.com","//evil.com","/%0A/evil.com","/%0d/evil.com","/%00","/%7f","/%2509/evil.com","/..//evil.com","https://evil.com"]){
    const value=new URLSearchParams("next="+encoded).get("next");
    assert.equal(safeStorePath(value,"/"),"/");
    assert.equal(safeStorePath(value,"/auth/reset-password"),"/auth/reset-password");
  }
  assert.equal(safeStorePath(null,"/auth/reset-password"),"/auth/reset-password");
  const local="/choose-account?redirect=%2Faccount%3Ftab%3Dorders";
  assert.equal(safeStorePath(local),local);
});
