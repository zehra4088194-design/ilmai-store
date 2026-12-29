import test from "node:test";
import assert from "node:assert/strict";
import { family, lineage, orderedCategories, studyCollection, combineProducts, collectionUrl } from "./collections";
import { categoryUpdateSchema } from "../validators/product";
import type { Product } from "@/types/domain";

const category = (id:string, parentId?:string) => ({id, parentId, name:id, slug:id, sortOrder:0});
const accessories = category("accessories");
const watches = category("watches",accessories.id);
const smart = category("smart-watches",watches.id);
const shoes = category("shoes");
const all = [watches,accessories,smart,shoes];
const product = {slug:"watch-1",productType:"physical" as const,categories:[accessories,watches]};
test("parents include descendants, but not siblings, in catalogue order",()=>{
  assert.deepEqual([...family(all,"accessories")],["accessories","watches","smart-watches"]);
  assert.deepEqual(orderedCategories(all),[accessories,watches,smart,shoes]);
  assert.deepEqual(lineage(all,smart),[accessories,watches,smart]);
  assert.equal(collectionUrl("shoes","blue pair"),"/store?category=shoes&search=blue+pair");
});
test("admin can detach a child and malformed cycles terminate",()=>{
  assert.deepEqual(categoryUpdateSchema.parse({parentId:null}),{parentId:null});
  const cyclic = [category("a","b"),category("b","a")];
  assert.equal(orderedCategories(cyclic).length,2);
  assert.equal(family(cyclic,"a").size,2);
  assert.equal(lineage(cyclic,cyclic[0]!).length,2);
});
test("study ads use an assigned active category, prefer a child and allow an override",()=>{
  assert.equal(studyCollection(product,all),"/store?category=watches&type=physical&first=watch-1");
  assert.equal(studyCollection({...product,adCollectionId:"accessories"},all),"/store?category=accessories&type=physical&first=watch-1");
  assert.equal(studyCollection({...product,adCollectionId:"shoes"},all),studyCollection(product,all));
  assert.equal(studyCollection(product,[shoes]),undefined);
  assert.equal(studyCollection({...product,productType:"digital"},all),undefined);
  assert.equal(studyCollection({...product,slug:"notes-123"},all),undefined);
});
test("promoted products from later pages show only once",()=>{
  const items = Array.from({length:50},(_,i)=>({id:String(i)} as Product));
  const first = combineProducts([items[45]!],items.slice(0,24));
  const merged = combineProducts(first,items.slice(24));
  assert.equal(merged[0]?.id,"45");
  assert.equal(merged.length,50);
});
