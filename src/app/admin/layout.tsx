import { DashboardMark } from "@/components/store/brand";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { DashboardMobileNav } from "@/components/dashboard/DashboardMobileNav";

export const dynamic = "force-dynamic";
const navigation = [["Overview", "/admin"], ["Requests", "/admin/requests"], ["ApnaDropship", "/admin/products/apna"], ["CJ Dropshipping", "/admin/products/cj"], ["Gelato", "/admin/gelato"], ["Products", "/admin/products"], ["IlmAI Notes", "/admin/ilm-ai-notes"], ["Note Requests", "/admin/university-note-requests"], ["Inventory", "/admin/inventory"], ["Supplier stock", "/admin/supplier-stock"], ["Orders", "/admin/orders"], ["Payments", "/admin/payments"], ["Returns", "/admin/returns"], ["Categories", "/admin/categories"], ["Promotions & banners", "/admin/promotions"], ["Reviews", "/admin/reviews"], ["Sellers", "/admin/sellers"], ["Shopkeepers", "/admin/shopkeepers"], ["Audit log", "/admin/audit-log"], ["Settings", "/admin/settings"]] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <div className="min-h-screen bg-[#F1F5F9] text-[#0B1D3A]"><aside className="fixed left-0 top-0 hidden h-dvh w-64 flex-col overflow-hidden border-r bg-[#0B1D3A] p-6 text-white lg:flex"><Link href="/admin" className="flex shrink-0 items-center gap-3 text-lg font-bold"><DashboardMark /> Store Admin</Link><nav aria-label="Admin navigation" tabIndex={0} className="mt-6 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden overscroll-contain pb-4 pr-2 text-sm [scrollbar-gutter:stable] [scrollbar-width:thin]">{navigation.map(([label, href]) => <Link className="shrink-0 rounded-xl px-4 py-3 hover:bg-white/10" href={href} key={href}>{label}</Link>)}</nav></aside><div className="lg:pl-64"><header className="border-b bg-white px-5 py-5 lg:px-10"><div className="flex items-center justify-between gap-4"><div className="flex items-center gap-3"><DashboardMobileNav brandLabel="Store Admin" navigation={navigation} /><span className="font-semibold">Control centre</span></div><Link href="/" className="text-sm font-semibold text-[#0F766E]">View store ↗</Link></div></header>{children}</div></div>;
}
