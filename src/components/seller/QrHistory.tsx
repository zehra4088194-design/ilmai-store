import { SellerService } from "@/services/SellerService";
import { displayDate } from "@/lib/seller-plan";

export async function QrHistory({id}:{id:string}) {
  const rows=await SellerService.history(id);
  return <section className="mt-6 rounded-2xl border bg-white p-5">
    <h2 className="text-lg font-bold">Recent QR activity</h2>
    <p className="mb-3 text-sm text-slate-600">Last 25 generations. Amounts are requests, not confirmed payments.</p>
    {!rows.length && <p>No QR generated yet.</p>}
    {rows.map((row,i)=><div key={i} className="flex flex-wrap justify-between gap-3 border-t py-3 text-sm">
      <span>{displayDate(row.created_at)}</span><span className="capitalize">{row.provider} · {row.kind} · ••••{row.last_four}</span>
      <strong>Rs. {Number(row.amount).toLocaleString("en-PK")}</strong></div>)}
  </section>;
}
