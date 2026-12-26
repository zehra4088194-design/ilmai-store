import Link from "next/link";
import {requireAdmin} from "@/lib/auth/admin";
import {SellerService} from "@/services/SellerService";
import {QrHistory} from "@/components/seller/QrHistory";
import {displayDate} from "@/lib/seller-plan";

export default async function Page({params}:{params:Promise<{id:string}>}){
  await requireAdmin();
  const {id}=await params;
  const seller=await SellerService.getOwnProfile(id);
  return <main className="mx-auto max-w-4xl p-6">
    <Link href="/admin/sellers">← Sellers</Link>
    <h1 className="my-5 text-2xl font-bold">{seller.businessName || seller.email}</h1>
    <p>Used {seller.qrUsed} / {seller.qrLimit??"Unlimited"} · Lifetime {seller.qrTotal} · QR expiry {displayDate(seller.qrExpires)}</p>
    <QrHistory id={id}/>
  </main>;
}
