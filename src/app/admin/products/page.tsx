import { requireAdmin } from "@/lib/auth/admin";
import Link from "next/link";
import { bulkCatalog } from "@/services/BulkCatalog";
import { BulkProducts } from "./BulkProducts";
export default async function AdminProductsPage() {
  await requireAdmin();
  const rows = await bulkCatalog();
  return (
    <main className="mx-auto max-w-6xl p-6 lg:p-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#0F766E]">
            Catalog control
          </p>
          <h1 className="display-font mt-2 text-5xl">Products</h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/admin/products/markaz"
            className="rounded-full bg-green-700 px-5 py-3 text-sm font-bold text-white"
          >
            Import Markaz Excel
          </Link>
          <Link
            href="/admin/products/cj"
            className="rounded-full bg-slate-900 px-5 py-3 text-sm font-bold text-white"
          >
            Import from CJ
          </Link>
          <Link href="/admin/products/apna" className="rounded-full bg-emerald-800 px-5 py-3 text-sm font-bold text-white">
            Import from ApnaDropship
          </Link>
          <Link
            href="/admin/products/hhc"
            className="rounded-full bg-teal-700 px-5 py-3 text-sm font-bold text-white"
          >
            Import from HHC
          </Link>
          <Link
            href="/admin/ilm-ai-notes"
            className="rounded-full border border-[#0F766E]/20 bg-[#ECFDF5] px-5 py-3 text-sm font-bold text-[#0F766E]"
          >
            IlmAI Notes
          </Link>
          <Link
            href="/admin/products/import"
            className="rounded-full border px-5 py-3 text-sm font-bold text-[#0B1D3A]"
          >
            Bulk import
          </Link>
          <Link
            href="/admin/products/new"
            className="rounded-full bg-[#0B1D3A] px-5 py-3 text-sm font-bold text-white"
          >
            + New product
          </Link>
        </div>
      </div>
      <BulkProducts rows={rows} />
    </main>
  );
}
