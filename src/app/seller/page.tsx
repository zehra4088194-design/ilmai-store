import Link from "next/link";
import { requireSeller } from "@/lib/auth/seller-page";
import { ProductService } from "@/services/ProductService";
import { ProductEventService } from "@/services/ProductEventService";
import { Eye, MousePointerClick, Package, QrCode, ShoppingBag } from "lucide-react";

export const dynamic = "force-dynamic";

function Metric({ icon: Icon, label, value }: { icon: typeof Eye; label: string; value: number | string }) {
  return (
    <div className="rounded-3xl border bg-white p-6">
      <div className="flex items-center gap-2 text-[#0F766E]"><Icon size={18} /><p className="text-sm font-bold text-[#64748B]">{label}</p></div>
      <p className="mt-3 text-4xl font-bold">{value}</p>
    </div>
  );
}

export default async function SellerOverviewPage() {
  const { sellerId, businessName } = await requireSeller();
  const products = await ProductService.sellerList(sellerId);
  const stats = await ProductEventService.statsForProducts(products.map((p) => p.id));

  let totalViews = 0, totalClicks = 0, totalSold = 0;
  for (const s of stats.values()) { totalViews += s.views; totalClicks += s.addToCarts; totalSold += s.unitsSold; }

  return (
    <main className="mx-auto max-w-6xl p-6 lg:p-10">
      <p className="text-xs font-bold uppercase tracking-[.2em] text-[#0F766E]">Seller dashboard</p>
      <h1 className="display-font mt-2 text-5xl">Welcome{businessName ? `, ${businessName}` : ""}.</h1>
      <p className="mt-3 text-[#64748B]">Everything below is scoped to your own listings — nothing else on the store is visible or editable from here.</p>

      <Link href="/seller/receive" className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#0F766E]/20 bg-white p-5 shadow-sm">
        <span>
          <span className="flex items-center gap-2 text-xs font-black uppercase tracking-[.14em] text-[#0F766E]"><QrCode size={14} /> Counter QR</span>
          <span className="mt-1 block text-lg font-black">Apna number lagao, price likho, payment QR foran ban jayega.</span>
        </span>
        <span className="rounded-full bg-[#0B1D3A] px-4 py-2 text-sm font-bold text-white">Open</span>
      </Link>

      <div className="mt-8 grid gap-4 sm:grid-cols-4">
        <Metric icon={Package} label="Products" value={products.length} />
        <Metric icon={Eye} label="Total views" value={totalViews} />
        <Metric icon={MousePointerClick} label="Add-to-bag clicks" value={totalClicks} />
        <Metric icon={ShoppingBag} label="Units sold" value={totalSold} />
      </div>

      <section className="mt-10 rounded-3xl border bg-white p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Your products</h2>
          <Link href="/seller/products/new" className="rounded-full bg-[#0B1D3A] px-4 py-2 text-sm font-bold text-white">+ New product</Link>
        </div>
        <div className="mt-5 grid gap-3">
          {products.slice(0, 8).map((product) => {
            const s = stats.get(product.id);
            return (
              <Link key={product.id} href={`/seller/products/${product.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F1F5F9] px-4 py-3 text-sm hover:bg-[#F1F5F9]">
                <span className="font-bold">{product.title}</span>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${product.status === "published" ? "bg-[#DCFCE7] text-[#0F766E]" : "bg-[#FFF3E8] text-[#C2410C]"}`}>{product.status}</span>
                <span className="text-[#64748B]"><Eye size={12} className="mr-1 inline" />{s?.views ?? 0} views</span>
                <span className="text-[#64748B]"><MousePointerClick size={12} className="mr-1 inline" />{s?.addToCarts ?? 0} clicks</span>
                <span className="font-bold text-[#0F766E]">{s?.unitsSold ?? 0} sold</span>
              </Link>
            );
          })}
          {!products.length && <p className="py-6 text-center text-[#64748B]">No products yet — add your first one.</p>}
        </div>
      </section>
    </main>
  );
}
