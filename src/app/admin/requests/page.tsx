import Link from "next/link";
import {requireAdmin} from "@/lib/auth/admin";
import {createSupabaseAdminClient} from "@/lib/supabase/server-admin";
import {MarkPaidButton} from "@/components/admin/MarkPaidButton";
import {RejectPaymentButton} from "@/components/admin/RejectPaymentButton";
import {ApnaBooking} from "@/components/admin/ApnaBooking";
import {Decision,type Kind} from "./Decision";

const tabs=["pending","accepted","declined"];
const links={order:"orders",seller:"sellers",notes:"university-note-requests",return:"returns",
  payment:"orders",product:"products",review:"reviews"};
type Row={kind:Kind|"cj";id:string;title:string;state:string;detail:string;created_at:string};

export default async function Requests({searchParams}:{searchParams:Promise<{tab?:string;page?:string}>}){
  await requireAdmin();
  const params=await searchParams;
  const tab=tabs.find(t=>t===params.tab)??"pending";
  const page=Math.max(1,Math.min(100000,Math.floor(Number(params.page)||1)));
  const size=30;
  const {data,error,count}=await createSupabaseAdminClient().from("admin_requests_with_cj").select("*",{count:"exact"})
    .eq("bucket",tab).order("created_at",{ascending:false}).order("kind").order("id").range((page-1)*size,page*size-1);
  if(error)return <p className="p-8">Could not load requests. Check the admin_requests migration and reload.</p>;
  return <main className="mx-auto max-w-5xl p-5 lg:p-10">
    <h1 className="mb-6 text-4xl font-bold">Requests</h1>
    <Link href="/admin/cj-orders" className="mb-4 block font-bold text-teal-800">CJ · Payment, approval &amp; tracking →</Link>
    <Link className="mb-4 block font-bold text-teal-800" href="/admin/gelato#orders">Gelato · Payment &amp; approval requests →</Link>
    <nav className="mb-6 flex flex-wrap gap-2">{tabs.map(t=><Link key={t} prefetch={false} href={"?tab="+t}
      aria-current={tab===t?"page":undefined} className={"rounded-full px-4 py-2 font-bold capitalize "+(tab===t?"bg-slate-900 text-white":"bg-white")}>
      {t}{tab===t?" · "+count:""}</Link>)}</nav>
    {!data.length&&<p>No {tab} requests on this page.</p>}
    {(data as Row[]).map(r=>{
      const order=r.kind==="order"||r.kind==="payment";
      const url=r.kind==="cj"?"/admin/cj-orders?id="+r.id:"/admin/"+links[r.kind]+(order?"?id="+r.id:r.kind==="product"?"/"+r.id:"");
      return <article key={r.kind+r.id} className="mb-4 grid gap-3 rounded-2xl border bg-white p-5">
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <strong className="capitalize text-teal-800">{r.kind} · {r.state.replaceAll("_"," ")}</strong>
          <time>{new Date(r.created_at).toLocaleString("en-PK",{timeZone:"Asia/Karachi"})}</time>
        </div>
        <h2 className="break-words text-lg font-bold">{r.title}</h2>
        <p className="break-words text-sm text-slate-600">{r.detail}</p>
        {tab==="pending"&&r.kind==="order"&&r.state==="apna_awaiting_admin"&&<ApnaBooking id={r.id}/>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link className="font-bold text-teal-800 underline" prefetch={false} href={url}>{r.kind==="cj"?"Review CJ order →":"View details"}</Link>
          {tab==="pending"&&r.kind!=="cj"&&(r.kind==="payment"?<div className="flex gap-2"><MarkPaidButton orderId={r.id}/><RejectPaymentButton orderId={r.id}/></div>:
            <Decision declineOnly={r.kind==="order"&&r.state==="apna_awaiting_admin"} id={r.id} kind={r.kind} hhc={r.kind==="order"&&r.state==="awaiting_admin"}/>)}
        </div>
      </article>;
    })}
    <div className="flex gap-4 font-semibold">
      {page>1&&<Link href={"?tab="+tab+"&page="+(page-1)}>← Previous</Link>}
      {(count??0)>page*size&&<Link href={"?tab="+tab+"&page="+(page+1)}>Next →</Link>}
    </div>
  </main>;
}
