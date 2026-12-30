import "server-only";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { formatMoney } from "@/lib/pricing";
import type { Row, Key } from "@/lib/bulk";

export async function bulkCatalog() {
  const client = db();
  async function list(source: Key["source"]) {
    const rows: Row[] = [];
    const table = {
      store: "products",
      cj: "cj_products",
      gelato: "gelato_products",
    }[source];
    const fields = {
      store:
        "id,title,slug,status,seller_id,product_type,base_price_minor,currency,mode:metadata->>fulfillment_mode,hidden:metadata->>supplier_hidden",
      cj: "id,title,company,brand,category,origin,published,stock_out,markup_cents,store_category,categories(name)",
      gelato: "id,title,uid,published,markup_cents,stock_out",
    }[source];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await client
        .from(table)
        .select(fields)
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + 499);
      if (error) {
        if (
          source !== "store" &&
          (error.code === "42P01" ||
            error.code === "PGRST205" ||
            error.code === "42703")
        )
          break;
        throw Error("Could not load " + source + " inventory.");
      }
      for (const p of data as unknown as {
        id: string;
        title: string;
        slug: string;
        status: Row["status"];
        seller_id: string | null;
        mode: string;
        hidden: string;
        product_type: string;
        base_price_minor: number;
        currency: string;
        company: string;
        brand: string;
        category: string;
        categories: { name: string } | null;
        origin: string;
        uid: string;
        published: boolean;
        stock_out: boolean;
        markup_cents: number;
      }[]) {
        if (source === "store") {
          if (!p.seller_id && p.slug.startsWith("notes-")) continue;
          rows.push({
            source,
            id: p.id,
            title: p.title,
            info: p.product_type + " · " + p.slug,
            label: "",
            price: formatMoney({
              amountMinor: p.base_price_minor,
              currency: p.currency,
            }),
            group: p.seller_id
              ? "Seller"
              : p.mode === "apna" ? "ApnaDropship"
              : p.mode === "hhc"
                ? "HHC"
                : p.mode === "markaz"
                  ? "Markaz"
                  : "Platform",
            status: p.status,
            stock: p.hidden === "true" ? "Sold out · hidden" : "",
            url: "/admin/products/" + p.id,
            live: "/store/" + p.slug,
          });
        } else {
          const cj = source === "cj";
          rows.push({
            source,
            id: p.id,
            title: p.title,
            info: cj
              ? [p.categories?.name || p.category, p.origin]
                  .filter(Boolean)
                  .join(" · ")
              : p.uid,
            label: p.brand || p.company || "",
            price: "Markup $" + (p.markup_cents / 100).toFixed(2),
            group: cj ? "CJ" : "Gelato",
            status: p.published ? "published" : "draft",
            stock: p.stock_out ? "Sold out" : "",
            url: cj
              ? "/admin/products/cj?item=" + p.id + "#listings"
              : "/admin/gelato",
            live: cj ? "/international/cj?item=" + p.id : "/international",
          });
        }
      }
      if (data.length < 500) break;
    }
    return rows;
  }
  const groups = await Promise.all([list("store"), list("cj"), list("gelato")]);
  return groups
    .flat()
    .sort(
      (a, b) =>
        Number(b.group === "Seller" && b.status === "draft") -
        Number(a.group === "Seller" && a.status === "draft"),
    );
}
