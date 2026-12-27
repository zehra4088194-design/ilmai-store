import { z } from "zod";
import { CJError, cjId } from "./cj";
export type Company = {
  company_id: string;
  category_id: string;
  company: string;
  category: string;
};
export class SkipCJ extends CJError {}
export function companyOf(raw: unknown, pid: string): Company {
  const res = z
    .object({
      pid: cjId,
      supplierId: cjId,
      categoryId: cjId,
      supplierName: z.string().nullish(),
      categoryName: z.string().nullish(),
    })
    .safeParse(raw);
  if (
    !res.success ||
    res.data.pid !== pid ||
    ["0", "-1", "null", "undefined"].includes(res.data.supplierId) ||
    res.data.categoryId === "0"
  )
    throw new SkipCJ(
      "CJ did not identify a supplier and category for this product. Use individual import.",
    );
  const p = res.data;
  return {
    company_id: p.supplierId,
    category_id: p.categoryId,
    company: p.supplierName?.trim() || p.supplierId,
    category: p.categoryName?.trim() || p.categoryId,
  };
}
export function verifyCompany(
  raw: unknown,
  pid: string,
  expected: Pick<Company, "company_id" | "category_id">,
) {
  const actual = companyOf(raw, pid);
  if (
    actual.company_id !== expected.company_id ||
    actual.category_id !== expected.category_id
  )
    throw new SkipCJ("Supplier or category mismatch.");
  return actual;
}
export function companyPage(raw: unknown, page: number) {
  const n = z.number().int().nonnegative();
  const d = z
    .object({
      pageNumber: n,
      totalRecords: n,
      totalPages: n,
      content: z.array(
        z.object({ productList: z.array(z.object({ id: cjId })).nullish() }),
      ),
    })
    .parse(raw);
  if (d.pageNumber !== page || page > 1000)
    throw new CJError("Unexpected CJ page.");
  const remaining = [
    ...new Set(d.content.flatMap((c) => c.productList?.map((p) => p.id) ?? [])),
  ];
  if (!remaining.length && d.totalPages > page)
    throw new CJError("Incomplete CJ page.");
  return { remaining, last_page: page >= d.totalPages, total: d.totalRecords };
}
export const brandKey = z.string().regex(/^[1-9]\d{0,18}$/);
export function categoryOf(raw: unknown, pid: string) {
  const p = z
    .object({ pid: cjId, categoryId: cjId, categoryName: z.string().nullish() })
    .parse(raw);
  if (p.pid !== pid || p.categoryId === "0")
    throw new SkipCJ("No matching CJ category.");
  return {
    category_id: p.categoryId,
    category: p.categoryName?.trim() || p.categoryId,
  };
}
export function brandPage(
  raw: unknown,
  page: number,
  category: string,
  brand: string,
) {
  const d = z
    .object({
      pageNum: z.number().int(),
      pageSize: z.number().int().positive(),
      total: z.number().int().nonnegative(),
      list: z.array(
        z.object({
          pid: cjId,
          categoryId: cjId,
          brandOpenId: z.unknown().optional(),
        }),
      ),
    })
    .parse(raw);
  if (
    d.pageNum !== page ||
    d.list.some(
      (p) =>
        p.categoryId !== category ||
        (p.brandOpenId != null && String(p.brandOpenId) !== brand),
    ) ||
    (!d.list.length && d.total > (page - 1) * d.pageSize)
  )
    throw new CJError("CJ returned an inconsistent brand page.");
  return {
    remaining: [...new Set(d.list.map((p) => p.pid))],
    last_page: page * d.pageSize >= d.total,
    total: d.total,
  };
}
export type Group = Pick<Company, "category_id" | "category"> & {
  company_id: string | null;
  company: string | null;
  brand_id: string | null;
  brand: string | null;
};
export function verifyGroup(raw: unknown, pid: string, g: Group) {
  if (g.company_id)
    return verifyCompany(raw, pid, {
      company_id: g.company_id,
      category_id: g.category_id,
    });
  const cat = categoryOf(raw, pid);
  const b = (raw as { brandOpenId?: unknown }).brandOpenId;
  if (
    !g.brand_id ||
    cat.category_id !== g.category_id ||
    (b != null && String(b) !== g.brand_id)
  )
    throw new SkipCJ("Brand/category mismatch.");
  return { ...cat, brand_id: g.brand_id, brand: g.brand };
}
