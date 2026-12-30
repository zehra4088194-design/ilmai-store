"use client";
import {useRouter} from "next/navigation";
import {useState} from "react";

export type Kind="seller"|"order"|"product"|"review"|"notes"|"return"|"payment";

export function Decision({kind,id,hhc,declineOnly}:{kind:Kind;id:string;hhc:boolean;declineOnly?:boolean}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function act(yes:boolean){
    const label=yes?(hhc?"Send a real COD order to HHC now?":kind==="product"?"Publish this listing?":"Accept this request?"):
      kind==="order"?"Cancel the entire order and restore stock?":kind==="product"?"Archive this listing?":"Decline this request?";
    if(busy||!confirm(label))return;
    setBusy(true);setError("");
    try{
      const [path,body]=kind==="order"?
        yes&&hhc?["hhc",{action:"confirm",id}]:["orders/"+id+(yes?"/accept":"/cancel"),{}]:
        kind==="seller"?["sellers/"+id,{expected:"pending",status:yes?"active":"rejected"}]:
        kind==="product"?["products/"+id,{status:yes?"published":"archived"}]:
        kind==="notes"?["university-note-requests/"+id,{status:yes?"in_progress":"cancelled"}]:
        [kind+"s/"+id,{status:yes?"approved":"rejected"}];
      const res=await fetch("/api/admin/"+path,{method:kind==="order"?"POST":"PATCH",
        headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!res.ok)throw Error((await res.json()).error||"Decision failed");
    }catch(e){setError(e instanceof Error?e.message:"Refresh before retrying.");}
    finally{router.refresh();setBusy(false);}
  }
  return <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
    {!declineOnly&&<button className="rounded-full bg-teal-800 px-4 py-2 text-white" disabled={busy} onClick={()=>act(true)}>
      {hhc?"Confirm & send to HHC":kind==="product"?"Accept & publish":"Accept"}</button>}
    <button className="rounded-full border border-red-200 px-4 py-2 text-red-700" disabled={busy} onClick={()=>act(false)}>Decline</button>
    {error&&<p role="alert" className="text-red-700">{error}</p>}
  </div>;
}
