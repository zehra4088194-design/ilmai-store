"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {formatMoney} from "@/lib/pricing";

type Mode="apna"|"markaz"|"hhc"|"local"|"third_party"|`seller_${string}`;
type Group={mode:Mode;due:number;lines:string[];parcel?:{tracking:string;carrier:string;deliveredAt?:string}};
type Props={id:string;groups:Group[];currency:string;cod:boolean;processing:boolean;pending:boolean;online:boolean};
export function Dispatch({id,groups,currency,cod,processing,pending,online}:Props){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const done=groups.every(g=>g.parcel);
  async function submit(payload:Record<string,unknown>,question:string){
    if(busy || !confirm(question))return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/admin/orders/"+id+"/dispatch",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      if(!response.ok) throw Error((await response.json()).error);
    }catch(e){setError(e instanceof Error?e.message:"Check booking status.");}
    finally{router.refresh();setBusy(false);}
  }
  return <div className="mt-5 grid gap-4 text-sm">
    {groups.map(g=>{
      const seller=g.mode.startsWith("seller_");
      const local=g.mode==="local";
      const amount=formatMoney({amountMinor:g.due,currency});
      return <section key={g.mode} className="rounded-2xl border bg-slate-50 p-4">
        <div className="flex flex-wrap justify-between gap-2"><strong>{g.mode==="apna"?"ApnaDropship · COD":g.mode==="markaz"?"Markaz · Manual order":g.mode==="hhc"?"HHC · Supplier delivery":seller?"Seller delivery · "+g.mode.slice(7,15):local?"Local · Your shop":"Third-party · Direct delivery"}</strong><span>{cod?"Collect "+amount:"Prepaid"}</span></div>
        <ul className="my-3">{g.lines.map((line,i)=><li key={i}>{line}</li>)}</ul>
        {g.parcel?<p className="font-semibold text-green-800">{g.parcel.carrier} · {g.parcel.tracking} {g.parcel.deliveredAt && "· Delivered by seller"}</p>:seller?<p>Waiting for the seller to add tracking.</p>:<>
          <p className="mb-3 text-slate-600">{g.mode==="apna"?"Check all ApnaDropship parcels above and record their tracking. Do not book again.":g.mode==="markaz"?"Place this order once in Markaz using the listed SKUs and amount. Record the tracking below.":g.mode==="hhc"?"Verify the booking in HHC and enter its courier tracking only. Do not book a second shipment.":!local?"The company ships directly. Record their tracking here. No API call.":pending?"Booking requested. Check Flaship before entering the tracking number manually.":online?"Pack the order and weigh the local parcel before booking.":"Automatic booking off. You can record existing tracking."}</p>
          {local && online && !pending && <form className="mb-4 flex flex-wrap gap-2" onSubmit={e=>{
            e.preventDefault();
            const weightKg=Number(new FormData(e.currentTarget).get("weight"));
            void submit({action:"book",weightKg},`Book a real Flaship shipment for local items only? Weight ${weightKg} kg. Collect ${amount}. Courier fees may apply.`);
          }}>
            <input required name="weight" type="number" min="0.001" max="500" step="0.001" placeholder="Packed kg" aria-label="Packed weight in kg" className="store-input w-36"/>
            <button disabled={busy} className="gold-btn px-4 py-3">Book local courier</button>
          </form>}
          <form className="flex flex-wrap gap-2" onSubmit={e=>{
            e.preventDefault();const data=new FormData(e.currentTarget);
            void submit({action:"record",mode:g.mode,carrier:data.get("carrier"),tracking:data.get("tracking")},"Save existing tracking without booking a courier?");
          }}>
            <input required name="carrier" maxLength={100} className="store-input min-w-0 flex-1" placeholder="Company" aria-label="Company"/>
            <input required name="tracking" maxLength={100} className="store-input min-w-0 flex-1" placeholder="Tracking / reference" aria-label="Tracking"/>
            <button disabled={busy} className="rounded-xl border bg-white px-4 py-3">Save tracking</button>
          </form>
        </>}
      </section>;
    })}
    {cod && processing && <form className="flex flex-wrap gap-3" onSubmit={e=>e.preventDefault()}>
      <input name="reference" aria-label="Receipt or return reference" placeholder="Receipt or return reference" className="store-input" required maxLength={100}/>
      {done && <button type="button" disabled={busy} className="gold-btn px-4 py-3" onClick={e=>{
        const form=e.currentTarget.form!;if(form.reportValidity())void submit({action:"collect",receipt:new FormData(form).get("reference")},"All parcels delivered and full cash collected?");
      }}>Confirm cash received</button>}
      <button type="button" disabled={busy} onClick={e=>{
        const form=e.currentTarget.form!;if(form.reportValidity())void submit({action:"return",reference:new FormData(form).get("reference")},"All parcels returned or voided externally? This restocks the entire order.");
      }}>Return entire order</button>
    </form>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </div>;
}
