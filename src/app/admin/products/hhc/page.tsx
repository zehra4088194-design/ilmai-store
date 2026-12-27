"use client";
import Link from "next/link";
import {importQueue,type ImportJob,type ImportRow} from "@/lib/hhc-queue";
import {useEffect,useState} from "react";
import {options,type Source} from "@/lib/hhc";

type Page={products:Source[];lastPage:number;page:number;search:string;skipped:number};
type Profile={id:number;bpName:string;bpDefault:boolean};

async function importOne(job:ImportJob){
  // Space catalog rechecks below the supplier rate limit.
  await new Promise(resolve=>setTimeout(resolve,200));
  const response=await fetch("/api/admin/hhc",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:"import",id:job.id,page:job.page,search:job.search,margin:job.margin,delivery:job.delivery,bulky:job.bulky}),
    signal:AbortSignal.timeout(45000)});
  const data=await response.json();
  if(!response.ok || !data.id)throw Error(data.error||"Check the catalog and retry.");
  return {id:data.id,existing:data.existing};
}

function available(p:Source){
  const variants=options(p);
  return variants.some(v=>v.stock>0) && variants.every(v=>v.cost>0);
}

export default function HhcPage(){
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [query,setQuery]=useState("");
  const [results,setResults]=useState<Page>();
  const [created,setCreated]=useState<Record<number,string>>({});
  const [margin,setMargin]=useState(0);
  const [delivery,setDelivery]=useState(0);
  const [bulky,setBulky]=useState<Record<number,boolean>>({});
  const [rows,setRows]=useState<ImportRow[]>([]);
  const [queue]=useState(()=>importQueue(importOne,setRows));
  const byId=new Map(rows.map(row=>[row.id,row]));
  const pending=rows.filter(row=>row.state==="queued"||row.state==="importing");
  const errors=rows.filter(row=>row.state==="failed");
  const valid=[margin,delivery].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000);
  const eligible=results?.products.filter(p=>available(p)&&!created[p.id]&&!byId.has(p.id))??[];
  function select(products:Source[]){
    if(!results||!valid)return;
    void queue.add(products.map(p=>({id:p.id,name:p.name,page:results.page,search:results.search,
      margin,delivery,bulky:!!bulky[p.id]})));
  }
  useEffect(()=>{
    if(!pending.length)return;
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true;}
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[pending.length]);
  async function run(input:Record<string,unknown>){
    if(busy)return;
    setBusy(true);setNotice("");
    try{
      const response=await fetch("/api/admin/hhc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
      const data=await response.json();
      if(!response.ok)throw Error(data.error??"Request failed.");
      if(input.action==="activate")setNotice("Key activated. Check your business profile next.");
      if(input.action==="profiles")setNotice(data.profiles.map((p:Profile)=>p.bpName+" · ID "+p.id+(p.bpDefault?" (default)":"")).join(" / ")||"No active verified business profile. Verify it in HHC before publishing.");
      if(input.action==="search"){
        setResults({...data,page:input.page,search:input.search});
        setCreated(prev=>({...prev,...data.existing}));
      }
    }catch(e){setNotice(e instanceof Error?e.message:"Check your connection.");}
    finally{setBusy(false);}
  }
  const button="rounded-xl border bg-white px-4 py-3 text-sm font-bold disabled:opacity-50";
  return <main className="mx-auto max-w-6xl p-5 lg:p-10">
    <Link href="/admin/products" className="font-bold text-teal-700">← Products</Link>
    <h1 className="mt-6 text-4xl font-bold">HHC catalog</h1>
    <p className="my-3 text-sm">Set markup and delivery first. Tick a product to import it immediately as a draft. Review stock, prices, delivery and categories before publishing. COD orders go to HHC only after you confirm them in Requests.</p>
    <fieldset disabled={busy} className="grid min-w-0 gap-5">
      <div className="flex flex-wrap gap-3">
        <button className={button} onClick={()=>{if(confirm("Activate the server key for https://ilmai.store? Only needed once per new key.")) void run({action:"activate"});}}>Activate new key</button>
        <button className={button} onClick={()=>run({action:"profiles"})}>Check business profiles</button>
      </div>
      <form className="grid gap-4 rounded-2xl bg-white p-5 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void run({action:"search",search:query,page:1});}}>
        <div className="flex gap-2 sm:col-span-2">
          <input className="store-input min-w-0 flex-1" aria-label="Search HHC" placeholder="Product name or browse all" maxLength={150} value={query} onChange={e=>setQuery(e.target.value)}/>
          <button className="rounded-xl bg-teal-700 px-5 font-bold text-white">Search</button>
        </div>
        <label>Markup per unit (PKR)<input className="store-input mt-1 w-full" required type="number" min="0" max="1000000" value={margin} onChange={e=>setMargin(Number(e.target.value))}/></label>
        <label>Store delivery fee (PKR)<input className="store-input mt-1 w-full" required type="number" min="0" max="1000000" value={delivery} onChange={e=>setDelivery(Number(e.target.value))}/></label>
        <p className="text-sm text-slate-600 sm:col-span-2">Include supplier charges and discounts in your markup. The store charges one delivery fee per cart. HHC costs are checked when an admin confirms the order.</p>
      </form>
      <p role="status" className="sticky top-2 z-10 rounded-xl bg-blue-950 px-4 py-3 text-white empty:hidden">{busy?"Working…":notice}</p>
      {(results||rows.length>0) && <section className="rounded-2xl border bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="status" className="font-semibold">{rows.length-pending.length-errors.length} complete · {pending.length} pending · {errors.length} failed</div>
          <button className={button} disabled={!eligible.length||!valid} onClick={()=>select(eligible)}>Select page · {eligible.length}</button>
        </div>
        {!valid && <p role="alert">Use whole PKR amounts from 0 to 1,000,000.</p>}
        {!!pending.length && <p className="mt-2 text-sm text-teal-800">Importing {pending[0]?.name}. Keep this tab open. You can search and select more products.</p>}
        {!!rows.length && <progress aria-label="Import progress" className="mt-3 w-full accent-teal-700" max={rows.length} value={rows.length-pending.length}/>}
        {!!errors.length && <ul className="mt-3 grid gap-2 text-sm text-red-800">{errors.map(row=>
          <li key={row.id}>{row.name} · {row.error} <button className="font-bold underline" onClick={()=>queue.add([row])}>Retry with original settings</button></li>)}</ul>}
        {!!rows.length && <details className="mt-3 text-sm"><summary className="cursor-pointer font-bold">Import list ({rows.length})</summary>
          <ul className="max-h-60 divide-y overflow-auto">{rows.map(row=><li key={row.id} className="flex items-center justify-between gap-3 py-2">
            <span>{row.name} · {row.state}</span>
            {row.state==="queued" && <button className="underline" onClick={()=>queue.remove(row.id)}>Remove</button>}
            {row.state==="complete" && <Link target="_blank" className="font-bold text-teal-700" href={"/admin/products/"+row.result.id}>{row.result.existing?"Existing product":"Review draft"} ↗</Link>}
          </li>)}</ul>
        </details>}
      </section>}
      {results && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button className={button} disabled={results.page<=1} onClick={()=>run({action:"search",search:results.search,page:results.page-1})}>Previous</button>
          <span>Page {results.page} / {results.lastPage} {results.skipped>0 && " · Unsupported listings: "+results.skipped}</span>
          <button className={button} disabled={results.page>=results.lastPage} onClick={()=>run({action:"search",search:results.search,page:results.page+1})}>Next</button>
        </div>
        {!results.products.length && <p>No matching products.</p>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {results.products.map(p=>{
            const variants=options(p);
            const row=byId.get(p.id);
            const linked=created[p.id]??(row?.state==="complete"?row.result.id:undefined);
            return <article key={p.id} className="flex flex-col gap-3 rounded-2xl border bg-white p-4">
              {p.product_thumbnail?.startsWith("https://") &&
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.product_thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-40 w-full rounded-xl object-contain"/>}
              <small>HHC #{p.id} · {p.store_name}</small>
              <h2 className="font-bold">{p.name}</h2>
              <ul className="mb-auto max-h-36 overflow-auto text-sm">{variants.map(v=><li key={v.id}>{v.name} · {v.stock} left · PKR {v.cost} → {Math.ceil(v.cost+margin)}</li>)}</ul>
              {linked?<Link target="_blank" className="font-bold text-teal-700" href={"/admin/products/"+linked}>Review imported product ↗</Link>:
              <div className="grid gap-3">
                <label className="text-sm"><input type="checkbox" disabled={!!row&&row.state!=="failed"} checked={!!bulky[p.id]} onChange={e=>setBulky({...bulky,[p.id]:e.target.checked})}/> Bulky shipment</label>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-blue-950 p-3 font-bold text-white">
                  <input type="checkbox" className="h-5 w-5 accent-teal-500" aria-label={"Import "+p.name}
                    checked={row?.state==="queued"||row?.state==="importing"}
                    disabled={row?.state==="importing"||(!valid&&row?.state!=="queued")||!available(p)}
                    onChange={e=>e.target.checked?select([p]):queue.remove(p.id)}/>
                  {!available(p)?"Unavailable":row?.state==="importing"?"Importing…":row?.state==="queued"?"Queued · untick to remove":row?.state==="failed"?"Retry import":"Select & import draft"}
                </label>
              </div>}
            </article>;
          })}
        </div>
      </>}
    </fieldset>
  </main>;
}
