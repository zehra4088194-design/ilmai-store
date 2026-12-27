import assert from "node:assert/strict";
import test from "node:test";
import {adminUpdateProductSchema,categoryUpdateSchema} from "./product";
import {bannerUpdateSchema,couponUpdateSchema,promotionUpdateSchema} from "./commerce";

test("Zod 4 partial updates never insert creation defaults on omitted fields",()=>{
  const decision={id:crypto.randomUUID(),status:"published"};
  assert.deepEqual(adminUpdateProductSchema.parse(decision),decision);
  assert.deepEqual(adminUpdateProductSchema.parse({id:decision.id,title:"New"}),{id:decision.id,title:"New"});
  for(const schema of [categoryUpdateSchema,bannerUpdateSchema,couponUpdateSchema,promotionUpdateSchema]){
    assert.deepEqual(schema.parse({}),{});
  }
});
