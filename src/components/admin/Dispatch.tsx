"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";

export function Dispatch({id,supplier,tracking,cod,processing}:{id:string;supplier?:string;tracking?:string;cod:boolean;processing:boolean}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const stage=tracking?"collect":supplier?"courier":"supplier";
  async function submit(action:string,form:FormData){
    const ref=String(form.get("reference")||"").trim()||undefined;
    const carrier=String(form.get("carrier")||"").trim()||undefined;
    if(!ref && (action==="return"||action==="collect")) return setError("Enter the receipt or return reference.");
    if(action==="courier" && Boolean(ref)!==Boolean(carrier)) return setError("Enter both carrier and tracking or leave both blank for automatic booking.");
    if(!confirm(action==="return"?"Confirm parcel returned or booking voided and restock?":action==="collect"?"Confirm delivery and full cash collection?":ref?"Record this existing booking?":"Send this order to the configured "+action+"?")) return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/admin/orders/"+id+"/dispatch",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,reference:ref,carrier,tracking:ref,receipt:ref})});
      if(!response.ok) throw Error((await response.json()).error);
      router.refresh();
    }catch(e){setError(e instanceof Error?e.message:"Check the booking status.");}
    finally{setBusy(false);}
  }
  return <form key={stage} className="mt-4 grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm" onSubmit={e=>{e.preventDefault();void submit(stage,new FormData(e.currentTarget));}}>
    <strong>{cod?"Cash on delivery":"Prepaid"} · {tracking?"Tracking "+tracking:supplier?"Supplier "+supplier:"Awaiting supplier"}</strong>
    {supplier && tracking && <small>Supplier reference · {supplier}</small>}
    {stage==="courier" && <input className="store-input" name="carrier" aria-label="Courier" placeholder="Courier name"/>}
    <input className="store-input" name="reference" aria-label="Reference" placeholder={tracking?"Cash receipt or return reference":supplier?"Tracking number":"Supplier order reference"}/>
    {!tracking && <small>Enter an existing booking or leave fields blank to request one from your provider.</small>}
    <div className="flex flex-wrap gap-3"><button disabled={busy} className="gold-btn px-4 py-3">{tracking?"Confirm delivered & cash received":supplier?"Book courier":"Send to supplier"}</button>
    {cod && processing && <button type="button" disabled={busy} onClick={e=>void submit("return",new FormData(e.currentTarget.form!))}>Returned / voided · restock</button>}</div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </form>;
}
