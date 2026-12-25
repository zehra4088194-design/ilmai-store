import test from "node:test";
import assert from "node:assert/strict";
import { allowedPrevious, sellerApproved } from "./seller-review";

test("only approved sellers may access products and deliveries",()=>{
  for (const status of [undefined,null,"pending","rejected","suspended","seller"]) {
    assert.equal(sellerApproved(status),false);
  }
  assert.equal(sellerApproved("active"),true);
});
test("review decisions are scoped to the status seen by the admin",()=>{
  assert.deepEqual(allowedPrevious("active","pending"),["pending"]);
  assert.deepEqual(allowedPrevious("rejected","pending"),["pending"]);
  assert.deepEqual(allowedPrevious("rejected","active"),[]);
  assert.deepEqual(allowedPrevious("active","rejected"),["rejected"]);
  assert.deepEqual(allowedPrevious("suspended","pending"),[]);
});
