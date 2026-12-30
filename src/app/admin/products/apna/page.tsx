import { requireAdmin } from "@/lib/auth/admin";
import { CategoryService } from "@/services/CategoryService";
import Catalog from "./Catalog";

export default async function ApnaPage() {
  await requireAdmin();
  const categories = await CategoryService.list();
  return (
    <Catalog
      categories={categories.map((c) => ({
        id: c.id,
        name:
          (c.parentId
            ? (categories.find((parent) => parent.id === c.parentId)?.name ??
                "") + " / "
            : "") + c.name,
      }))}
    />
  );
}
