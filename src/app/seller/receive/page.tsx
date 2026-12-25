import { redirect } from "next/navigation";
import { requireSeller } from "@/lib/auth/seller-page";
import { AuthenticationError } from "@/lib/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AccountRoleService } from "@/services/AccountRoleService";
import { SellerReceiveQr } from "@/components/seller/receive-qr";

export const dynamic = "force-dynamic";

export default async function SellerReceivePage() {
  try {
    await requireSeller();
  } catch (error) {
    if (error instanceof AuthenticationError) redirect("/login?redirect=/seller/receive");
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const mobile = user ? AccountRoleService.readPayoutMobile(user) : "";

  return (
    <main className="mx-auto max-w-6xl p-6 lg:p-10">
      <p className="text-xs font-bold uppercase tracking-[.2em] text-[#0F766E]">Seller hub</p>
      <h1 className="display-font mt-2 text-4xl sm:text-5xl">Receive payment.</h1>
      <p className="mt-3 max-w-2xl text-[#64748B]">Products jaisi baqi seller options wahin hain. Yeh naya option counter ke liye hai: number lagao, price likho, QR aa jayega.</p>
      <div className="mt-8">
        <SellerReceiveQr initialMobile={mobile} />
      </div>
    </main>
  );
}
