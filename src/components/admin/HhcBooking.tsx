"use client";
import {useRouter} from "next/navigation";
import {useState} from "react";
import type {HhcStatus} from "@/lib/hhc";

export function HhcBooking({id,booking}:{id:string;booking:HhcStatus}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function refresh(){
    const accept=booking.state==="awaiting_admin";
    if(busy || (accept&&!confirm("Send this real COD order to HHC now?")))return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/admin/hhc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:accept?"confirm":"refresh",id})});
      if(!response.ok)throw Error((await response.json()).error);
      router.refresh();
    }catch(e){setError(e instanceof Error?e.message:"Check HHC directly.");router.refresh();}
    finally{setBusy(false);}
  }
  return <section className={"mt-4 rounded-xl p-4 text-sm "+(booking.state==="booked"?"bg-teal-50":"bg-amber-100")}>
    <strong>HHC · {booking.state} · {booking.ref}</strong>
    {booking.ids?.map((n,i)=><p key={n}>Order #{n} {booking.statuses?.[i]}</p>)}
    {booking.state==="awaiting_admin"?<button className="ml-3 rounded-xl bg-teal-800 p-3 font-bold text-white" disabled={busy} onClick={refresh}>Confirm &amp; send to HHC</button>:booking.ids?.length?<button disabled={busy} className="mt-2 font-bold underline" onClick={refresh}>Refresh HHC status</button>:
      <p>Check the reference in HHC before taking action. No automatic retries. If no booking exists, arrange it manually after confirmation.</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
