import type { Category, Product } from "@/types/domain";

export function lineage(all: Category[], item: Category) {
  const result: Category[] = [];
  const seen = new Set<string>();
  let current: Category | undefined = item;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    result.unshift(current);
    const parentId: string | undefined = current.parentId;
    current = parentId ? all.find(c => c.id === parentId) : undefined;
  }
  return result;
}

export function family(all: Category[], rootId: string) {
  const ids = new Set([rootId]);
  for (const id of ids) {
    for (const c of all) if (c.parentId === id) ids.add(c.id);
  }
  return ids;
}

export function orderedCategories(all: Category[]) {
  const seen = new Set<string>();
  const out: Category[] = [];
  function add(c: Category) {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    out.push(c);
    all.filter(child => child.parentId === c.id).forEach(add);
  }
  all.filter(c => !all.some(p => p.id === c.parentId)).forEach(add);
  all.forEach(add);
  return out;
}

export function collectionUrl(slug?: string, search?: string) {
  const params = new URLSearchParams();
  if (slug) params.set("category", slug);
  if (search) params.set("search", search);
  return params.size ? "/store?" + params.toString() : "/store";
}

export function studyCollection(product: Pick<Product,"productType"|"slug"|"categories"|"adCollectionId">, all: Category[]) {
  if (!["book","physical"].includes(product.productType) || product.slug.startsWith("notes-")) return;
  const options = all.filter(c => product.categories.some(p => p.id === c.id));
  const selected = options.find(c => c.id === product.adCollectionId)
    ?? options.sort((a,b) => lineage(all,b).length - lineage(all,a).length
      || a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug))[0];
  if (!selected) return;
  return collectionUrl(selected.slug) + "&" + new URLSearchParams({type:product.productType,first:product.slug});
}

export function combineProducts(leading: Product[], rest: Product[]) {
  const items = new Map<string,Product>();
  for (const p of [...leading,...rest]) if (!items.has(p.id)) items.set(p.id,p);
  return Array.from(items.values());
}

type CatalogParams = Partial<Record<"search" | "category" | "page" | "first" | "type", string | string[]>>;

// Next gives us arrays for repeated query keys. Use the first occurrence like URLSearchParams.get.
export function catalogParams(params: CatalogParams) {
  function first(value?: string | string[]) {
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  }
  const page = Number(first(params.page));
  return {
    page: Number.isSafeInteger(page) && page > 0 && page <= Math.floor(Number.MAX_SAFE_INTEGER / 24) ? page : 1,
    category: first(params.category)?.toLowerCase(),
    search: first(params.search)?.slice(0, 200),
    type: first(params.type),
    first: first(params.first),
  };
}
