"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import type {SellerAccount} from "@/services/SellerService";
import {displayDate,expired} from "@/lib/seller-plan";

export function readPlan(form:HTMLFormElement){
  const fields=new FormData(form);
  return {term:fields.get("term"),scope:fields.get("scope"),limit:fields.get("limit")===""?null:Number(fields.get("limit")),
    days:fields.get("days")?Number(fields.get("days")):undefined};
}

export function PlanFields(){
  const [term,setTerm]=useState("month");
  const style="mt-1 w-full rounded-lg border bg-white p-2 font-normal";
  return <fieldset className="my-4 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm font-semibold sm:grid-cols-3">
    <label>Access<select className={style} name="scope"><option value="seller">Seller + QR</option><option value="qr">QR only · seller stays active</option></select></label>
    <label>Duration<select name="term" className={style} value={term} onChange={e=>setTerm(e.target.value)}>
      <option value="month">1 month</option><option value="year">1 year</option><option value="days">Custom days</option><option value="unlimited">No expiry</option>
    </select></label>
    {term==="days" && <label>Days<input name="days" className={style} type="number" min="1" max="3650" required/></label>}
    <label>QR generations<input name="limit" className={style} type="number" min="0" max="1000000" placeholder="Unlimited"/></label>
    <p className="text-xs font-normal text-slate-600 sm:col-span-3">One allowance for the entire term. Blank = unlimited, 0 = QR off. Scanning or printing again uses no credit. No automatic renewal.</p>
  </fieldset>;
}

export function SellerPlanRow({seller}:{seller:SellerAccount}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const active=seller.status==="active";
  return <details className="col-span-full rounded-xl border bg-white px-4 py-3">
    <summary className="cursor-pointer font-semibold text-teal-800">{active?
      `QR · ${seller.qrUsed} / ${seller.qrLimit??"∞"} used · ${seller.qrTotal} lifetime · ${expired(seller.qrExpires)?"Expired":"Until"} ${displayDate(seller.qrExpires)} · Manage plan`:
      "Choose plan & approve"}</summary>
    <form onSubmit={async e=>{
      e.preventDefault();
      if(busy || (active && !confirm("Replace the plan starting now? Current usage resets to zero and unused time is replaced. History is retained."))) return;
      const plan=readPlan(e.currentTarget);
      setBusy(true);setError("");
      try {
        const response=await fetch("/api/admin/sellers/"+seller.id,{method:"PATCH",headers:{"Content-Type":"application/json"},
          body:JSON.stringify(active?{plan,cycle:seller.qrCycle}:{plan,status:"active",expected:seller.status})});
        if(!response.ok) throw Error("Refresh to check seller status and try again.");
        router.refresh();
      }catch{setError("Unable to save. Refresh and check the current plan.");}
      finally{setBusy(false);}
    }}>
      {active && <p className="mt-3">Seller access · {displayDate(seller.sellerExpires)}</p>}
      <PlanFields/>
      <button disabled={busy} className="rounded-xl bg-teal-700 px-4 py-2 font-bold text-white">{active?"Start new term":"Approve with plan"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  </details>;
}
