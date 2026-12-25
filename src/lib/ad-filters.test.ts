import test from "node:test";
import assert from "node:assert/strict";
import {adFiltersSchema,adTargetingMetadata,normalizeGrade} from "./ad-filters";

test("multiple targeting choices persist together and clear legacy values",()=>{
  const filters={roles:["student","teacher"],gender:"girl",grades:["GRADE_9","GRADE_11"],subjects:["Physics","English"]};
  const saved=adTargetingMetadata({adFilters:adFiltersSchema.parse(filters)});
  assert.deepEqual(saved.ad_filters,filters);
  assert.equal(saved.ad_grade_level,null);
  assert.equal(adFiltersSchema.safeParse({...filters,gender:"other"}).success,false);
  assert.equal(adFiltersSchema.safeParse({...filters,grades:["unknown"]}).success,false);
});

test("reset differs from a partial product update",()=>{
  assert.deepEqual(adTargetingMetadata({}),{});
  const all=adFiltersSchema.parse({gender:"both",roles:[],grades:[],subjects:[]});
  assert.deepEqual(adTargetingMetadata({adFilters:all}).ad_filters,all);
  assert.equal(normalizeGrade("Class 10"),"GRADE_10");
  assert.equal(normalizeGrade("GRADE_12"),"GRADE_12");
});
