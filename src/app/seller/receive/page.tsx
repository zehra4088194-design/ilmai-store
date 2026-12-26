import {AccountRoleService} from "@/services/AccountRoleService";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {requireSeller} from "@/lib/auth/seller-page";
import {SellerService} from "@/services/SellerService";
import {SellerReceiveQr} from "@/components/seller/receive-qr";
import {QrHistory} from "@/components/seller/QrHistory";
import {displayDate,expired} from "@/lib/seller-plan";

export const dynamic="force-dynamic";
export default async function SellerReceivePage(){
  const {sellerId}=await requireSeller();
  const {data:{user}}=await (await createSupabaseServerClient()).auth.getUser();
  const seller=await SellerService.getOwnProfile(sellerId);
  const remaining=seller.qrLimit===null?null:Math.max(0,seller.qrLimit-seller.qrUsed);
  return <main className="mx-auto max-w-5xl space-y-5 p-6 lg:p-10">
    <h1 className="display-font text-4xl">Receive payment</h1>
    <section className="flex flex-wrap justify-between gap-4 rounded-2xl bg-[#0B1D3A] p-5 text-white">
      <strong>Used {seller.qrUsed} · Remaining {remaining??"Unlimited"}</strong>
      <span>QR access · {displayDate(seller.qrExpires)}</span>
    </section>
    <SellerReceiveQr key={sellerId} initialMobile={user?AccountRoleService.readPayoutMobile(user):""} blocked={expired(seller.qrExpires)||remaining===0}/>
    <QrHistory id={sellerId}/>
  </main>;
}
