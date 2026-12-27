"use client";
import {useRouter} from "next/navigation";
import {useState} from "react";
import type {HhcStatus} from "@/lib/hhc";

export function HhcBooking({id,booking}:{id:string;booking:HhcStatus}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function refresh(){
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/admin/hhc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"refresh",id})});
      if(!response.ok)throw Error();
      router.refresh();
    }catch{setError("Unable to refresh. Check HHC directly.");}
    finally{setBusy(false);}
  }
  return <section className={"mt-4 rounded-xl p-4 text-sm "+(booking.state==="booked"?"bg-teal-50":"bg-amber-100")}>
    <strong>HHC · {booking.state} · {booking.ref}</strong>
    {booking.ids?.map((n,i)=><p key={n}>Order #{n} {booking.statuses?.[i]}</p>)}
    {booking.ids?.length?<button disabled={busy} className="mt-2 font-bold underline" onClick={refresh}>Refresh HHC status</button>:
      <p>Check the reference in HHC before taking action. No automatic retries. If no booking exists, arrange it manually after confirmation.</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
