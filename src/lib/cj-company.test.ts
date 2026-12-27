import test from "node:test";
import assert from "node:assert/strict";
import {
  companyOf,
  verifyGroup,
  companyPage,
  brandPage,
  brandKey,
} from "./cj-company";
test("CJ supplier ID and category must match separately, even for identical names", () => {
  const p = {
    pid: "a",
    supplierName: "Acme",
    supplierId: "1234567890123456789",
    categoryId: "C1",
  };
  const g = { ...companyOf(p, "a"), brand_id: null, brand: null };
  assert.equal(g.company_id, "1234567890123456789");
  for (const prop of ["supplierId", "pid", "categoryId"])
    assert.throws(() => verifyGroup({ ...p, [prop]: "wrong" }, "a", g));
  assert.throws(() => companyOf({ ...p, supplierId: "" }, "a"));
});
test("Company import resumes on the correct page without trusting product names", () => {
  const d = {
    totalPages: 2,
    totalRecords: 101,
    pageNumber: 1,
    content: [{ productList: [{ id: "a" }, { id: "b" }, { id: "a" }] }],
  };
  assert.deepEqual(companyPage(d, 1), {
    remaining: ["a", "b"],
    last_page: false,
    total: 101,
  });
  assert.throws(() => companyPage(d, 2));
  assert.throws(() => companyPage({ ...d, content: [] }, 1));
});
test("Brand ID is a decimal string with no rounding and cannot fall back to other categories", () => {
  const id = brandKey.parse("8261988533121123456");
  const raw = {
    pageNum: 1,
    pageSize: 20,
    total: 1,
    list: [{ pid: "p1", categoryId: "xyz", brandOpenId: id }],
  };
  assert.deepEqual(brandPage(raw, 1, "xyz", id).remaining, ["p1"]);
  assert.throws(() => brandPage(raw, 1, "xyz", "123"));
  assert.throws(() => brandPage(raw, 1, "other", id));
  assert.throws(() => brandKey.parse("Acme"));
});
