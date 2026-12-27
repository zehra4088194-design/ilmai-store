import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ProductService } from "@/services/ProductService";
import { formatMoney } from "@/lib/pricing";

export default async function AdminProductsPage() {
  const allProducts = await ProductService.adminList();
  const needsReview = (p: typeof allProducts[number]) => Boolean(p.sellerId && p.status==="draft");
  const products = allProducts.filter((p) => p.sellerId || !p.slug.startsWith("notes-"))
    .sort((a,b)=>Number(needsReview(b))-Number(needsReview(a)));
  return (
    <main className="mx-auto max-w-6xl p-6 lg:p-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#0F766E]">Catalog control</p>
          <h1 className="display-font mt-2 text-5xl">Products</h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/admin/products/markaz" className="rounded-full bg-green-700 px-5 py-3 text-sm font-bold text-white">Import Markaz Excel</Link>
          <Link href="/admin/products/cj" className="rounded-full bg-slate-900 px-5 py-3 text-sm font-bold text-white">Import from CJ</Link>
          <Link href="/admin/products/hhc" className="rounded-full bg-teal-700 px-5 py-3 text-sm font-bold text-white">Import from HHC</Link>
          <Link href="/admin/ilm-ai-notes" className="rounded-full border border-[#0F766E]/20 bg-[#ECFDF5] px-5 py-3 text-sm font-bold text-[#0F766E]">IlmAI Notes</Link>
          <Link href="/admin/products/import" className="rounded-full border px-5 py-3 text-sm font-bold text-[#0B1D3A]">Bulk import</Link>
          <Link href="/admin/products/new" className="rounded-full bg-[#0B1D3A] px-5 py-3 text-sm font-bold text-white">+ New product</Link>
        </div>
      </div>
      <div className="mt-8 overflow-x-auto rounded-3xl border bg-white">
        <div className="min-w-[650px]">
          <div className="grid grid-cols-[1fr_120px_120px_100px_90px_40px] gap-4 border-b px-5 py-4 text-xs font-bold uppercase tracking-widest text-[#64748B]">
            <span>Product</span><span>Type</span><span>Price</span><span>Status</span><span>Owner</span><span />
          </div>
          {products.map((p) => (
            <div key={p.id} className="grid grid-cols-[1fr_120px_120px_100px_90px_40px] items-center gap-4 border-b px-5 py-5 text-sm hover:bg-[#F1F5F9]">
              <Link href={`/admin/products/${p.id}`} className="font-bold">
                {p.title}
                <small className="mt-1 block font-normal text-[#64748B]">{p.slug}</small>
              </Link>
              <Link href={`/admin/products/${p.id}`}>{p.productType}</Link>
              <Link href={`/admin/products/${p.id}`}>{formatMoney(p.basePrice)}</Link>
              <Link href={`/admin/products/${p.id}`} className="text-[#0F766E]">{needsReview(p) ? "Review draft" : p.status}</Link>
              <Link href={`/admin/products/${p.id}`}>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${p.sellerId ? "bg-[#DCFCE7] text-[#0F766E]" : "bg-[#F1F5F9] text-[#64748B]"}`}>{p.sellerId ? "Seller" : "Platform"}</span>
              </Link>
              <Link href={`/store/${p.slug}`} title="View live" className="text-[#64748B] hover:text-[#0F766E]"><ArrowUpRight size={16} /></Link>
            </div>
          ))}
          {!products.length && <p className="p-10 text-center text-[#64748B]">No products yet.</p>}
        </div>
      </div>
    </main>
  );
}
