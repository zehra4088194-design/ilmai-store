import { catalogParams, combineProducts, family } from "@/lib/collections";
import { PHYSICAL_GOODS_ENABLED } from "@/constants/product";
import { ProductService } from "@/services/ProductService";
import { CategoryService } from "@/services/CategoryService";
import { WishlistService } from "@/services/WishlistService";
import { productListQuerySchema } from "@/validators/product";
import { Storefront } from "@/components/storefront";
import { getPlatformSettings } from "@/lib/platform-settings/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Books, Notes, Accessories & Software | IlmAI Store",
  description: "Browse books, course notes, physical goods and apps from the official IlmAI Store.",
  alternates: { canonical: "/store" },
};

type SearchParams = Promise<Parameters<typeof catalogParams>[0]>;

export default async function StorePage({ searchParams }: { searchParams: SearchParams }) {
  const { search, category, page, type, first } = catalogParams(await searchParams);
  // Apps get their own shelf. Both the dedicated /store?type=app link and an
  // "apps"/"softwares" category link (in case an admin created one) route to
  // the app-only listing instead of the general catalog, which excludes apps.
  const isAppsListing = type === "app" || ["app", "apps", "software", "softwares"].includes(category ?? "");
  // Previously always requested page 1 / 24 and never read a page/category
  // param at all — anything past the first 24 published products, or a
  // real category filter, was unreachable via the URL.
  const query = productListQuerySchema.parse({ page, pageSize: 24, sort: "newest", search: search || undefined, categorySlug: isAppsListing ? undefined : category || undefined, productType: isAppsListing ? "app" : PHYSICAL_GOODS_ENABLED && (type === "physical" || type === "book") ? type : undefined });
  const { data: { user } } = await (await createSupabaseServerClient()).auth.getUser();

  const [{ items: products, total }, categories, settings, wishlistProductIds] = await Promise.all([
    ProductService.list(query),
    CategoryService.list(),
    getPlatformSettings(),
    user ? WishlistService.listProductIds(user.id) : Promise.resolve(new Set<string>()),
  ]);

  const selected = categories.find(c => c.slug === query.categorySlug);
  let items = products;
  if (selected && query.page === 1 && !search && typeof first === "string" && /^[a-z0-9-]{1,160}$/.test(first) && !first.startsWith("notes-")) {
    const pin = products.find(p => p.slug === first) ?? await ProductService.getBySlug(first).catch(() => null);
    const ids = family(categories, selected.id);
    if (pin && pin.productType === query.productType && pin.categories.some(c => ids.has(c.id))) {
      items = combineProducts([pin], products);
    }
  }
  return (
    <Storefront
      key={JSON.stringify([query,first])}
      products={items}
      categories={categories}
      initialSearch={search ?? ""}
      catalogMode
      usdToPkr={settings.exchangeRate.usdToPkr}
      wishlistProductIds={Array.from(wishlistProductIds)}
      isLoggedIn={Boolean(user)}
      pagination={{ page: query.page, pageSize: query.pageSize, total, categorySlug: query.categorySlug, search, productType: query.productType }}
    />
  );
}
