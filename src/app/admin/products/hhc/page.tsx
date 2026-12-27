"use client";
import Link from "next/link";
import {useState} from "react";
import {options,type Source} from "@/lib/hhc";

type Page={products:Source[];lastPage:number;page:number;search:string;skipped:number};
type Profile={id:number;bpName:string;bpDefault:boolean};

export default function HhcPage(){
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [query,setQuery]=useState("");
  const [results,setResults]=useState<Page>();
  const [created,setCreated]=useState<Record<number,string>>({});
  const [margin,setMargin]=useState(0);
  const [delivery,setDelivery]=useState(0);
  async function run(input:Record<string,unknown>){
    if(busy)return;
    setBusy(true);setNotice("");
    try{
      const response=await fetch("/api/admin/hhc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});
      const data=await response.json();
      if(!response.ok)throw Error(data.error??"Request failed.");
      if(input.action==="activate")setNotice("Key activated. Check your business profile next.");
      if(input.action==="profiles")setNotice(data.profiles.map((p:Profile)=>p.bpName+" · ID "+p.id+(p.bpDefault?" (default)":"")).join(" / ")||"No active verified business profile. Verify it in HHC before publishing.");
      if(input.action==="search")setResults({...data,page:input.page,search:input.search});
      if(input.action==="import")setCreated(prev=>({...prev,[Number(input.id)]:data.id}));
    }catch(e){setNotice(e instanceof Error?e.message:"Check your connection.");}
    finally{setBusy(false);}
  }
  const button="rounded-xl border bg-white px-4 py-3 text-sm font-bold disabled:opacity-50";
  return <main className="mx-auto max-w-6xl p-5 lg:p-10">
    <Link href="/admin/products" className="font-bold text-teal-700">← Products</Link>
    <h1 className="mt-6 text-4xl font-bold">HHC catalog</h1>
    <p className="my-3 text-sm">Import as draft. Review stock, prices, delivery and categories before publishing. Published items book automatically on COD checkout.</p>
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
        <p className="text-sm text-slate-600 sm:col-span-2">Include supplier charges and discounts in your markup. The store charges one delivery fee per cart. HHC costs are checked again at checkout.</p>
      </form>
      <p role="status" className="sticky top-2 z-10 rounded-xl bg-blue-950 px-4 py-3 text-white empty:hidden">{busy?"Working…":notice}</p>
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
            return <article key={p.id} className="flex flex-col gap-3 rounded-2xl border bg-white p-4">
              {p.product_thumbnail?.startsWith("https://") &&
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.product_thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-40 w-full rounded-xl object-contain"/>}
              <small>HHC #{p.id} · {p.store_name}</small>
              <h2 className="font-bold">{p.name}</h2>
              <ul className="mb-auto max-h-36 overflow-auto text-sm">{variants.map(v=><li key={v.id}>{v.name} · {v.stock} left · PKR {v.cost} → {Math.ceil(v.cost+margin)}</li>)}</ul>
              {created[p.id]?<Link className="font-bold text-teal-700" href={"/admin/products/"+created[p.id]}>Review draft →</Link>:
              <form className="grid gap-3" onSubmit={e=>{e.preventDefault();void run({action:"import",id:p.id,page:results.page,search:results.search,margin,delivery,bulky:new FormData(e.currentTarget).has("bulky")});}}>
                <label className="text-sm"><input type="checkbox" name="bulky"/> Bulky shipment</label>
                <button disabled={!variants.some(v=>v.stock>0)} className="rounded-xl bg-blue-950 p-3 font-bold text-white disabled:opacity-40">Import draft</button>
              </form>}
            </article>;
          })}
        </div>
      </>}
    </fieldset>
  </main>;
}
