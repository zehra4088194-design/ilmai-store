import {expired} from "@/lib/seller-plan";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";

export default async function RequestStatus() {
  const {data:{user}} = await (await createSupabaseServerClient()).auth.getUser();
  if (!user) redirect("/login?redirect=/seller");
  const {data,error} = await createSupabaseAdminClient().from("sellers").select("status,seller_expires_at").eq("id",user.id).maybeSingle();
  if (error) throw error;
  if (data?.status === "active" && expired(data.seller_expires_at)) return <main className="mx-auto max-w-lg py-20"><h1 className="mb-4 text-2xl font-bold">Seller plan expired</h1>Contact admin to renew. <Link href="/seller/orders" className="underline">Manage existing deliveries</Link></main>;
  if (data?.status === "active") redirect("/seller");
  const [title,message] = data?.status === "pending"
    ? ["Seller request pending", "An admin will review your request. Once approved, you can submit products for review and manage your deliveries."]
    : data?.status === "rejected"
      ? ["Seller request rejected", "The admin declined your application. You can still shop with this account."]
      : data?.status === "suspended"
        ? ["Seller access suspended", "Contact store support about your account and any outstanding deliveries."]
        : ["Seller access required", "This account has no seller application."];
  return <main className="mx-auto max-w-lg px-5 py-20">
    <section className="rounded-3xl border bg-white p-8 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-widest text-teal-700">IlmAI Store · Seller Hub</p>
      <h1 className="my-4 text-3xl font-bold">{title}</h1>
      <p className="mb-6 leading-7 text-slate-600">{message}</p>
      <Link className="font-semibold text-teal-800" href="/store">Continue shopping →</Link>
    </section>
  </main>;
}
