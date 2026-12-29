import type { SupabaseClient } from "@supabase/supabase-js";
import { ConflictError } from "../lib/errors";

/** Called after the ownership/version check. Never detach old links if replacement fails. */
export async function saveCategoryLinks(
  db: SupabaseClient,
  productId: string,
  categoryIds: string[],
  previous: { category_id: string }[] = [],
) {
  const current = new Set(previous.map(row => row.category_id));
  const wanted = new Set(categoryIds);
  const add = [...wanted].filter(id => !current.has(id));
  const remove = [...current].filter(id => !wanted.has(id));
  if (add.length) {
    const { error } = await db.from("product_categories").upsert(
      add.map(category_id => ({ product_id: productId, category_id })),
      { onConflict: "product_id,category_id", ignoreDuplicates: true },
    );
    if (error) throw new ConflictError("Product saved, but categories could not be added. Refresh the product and check the selection.");
  }
  if (remove.length) {
    const { error } = await db.from("product_categories").delete()
      .eq("product_id", productId).in("category_id", remove);
    if (error) throw new ConflictError("Some old categories could not be removed. Refresh the product and check the selection.");
  }
}
