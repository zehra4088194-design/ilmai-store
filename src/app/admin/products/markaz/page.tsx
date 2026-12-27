"use client";
import Link from "next/link";
import {useRef,useState} from "react";
import {UploadCloud} from "lucide-react";

type Row={title:string;sku:string;variants:number;images:number;price:number;id?:string;status:string};

export default function MarkazPage(){
  const active=useRef(false);
  const [progress,setProgress]=useState("");
  const [rows,setRows]=useState<Row[]>([]);
  const [errors,setErrors]=useState<string[]>([]);
  const [over,setOver]=useState(false);

  async function upload(files:File[]){
    if(active.current||!files.length)return;
    active.current=true;
    setRows([]);setErrors([]);
    try{
      for(const file of files){
        try{
          if(!/\.xlsx$/i.test(file.name)||file.size>8388608)throw Error("Choose an XLSX file up to 8 MB.");
          let offset=0,total=0;
          do{
            setProgress(file.name+" · "+offset+(total?" / "+total:"")+" processed");
            const response=await fetch("/api/admin/markaz",{method:"POST",body:file,
              headers:{"Content-Type":"application/octet-stream","X-Markaz-Offset":String(offset)}});
            const data=await response.json();
            if(!response.ok||!data.rows?.length)throw Error(data.error||"Drop the file again to retry.");
            setRows(old=>[...old,...data.rows]);
            total=data.total;
            offset+=data.rows.length;
          }while(offset<total);
        }catch(e){
          setErrors(old=>[...old,file.name+" · "+(e instanceof Error?e.message:"Retry upload")]);
        }
      }
    }finally{active.current=false;setProgress("");}
  }
  return <main className="mx-auto max-w-4xl p-6 lg:p-10">
    <Link href="/admin/products" prefetch={false} className="font-semibold text-teal-800">← Products</Link>
    <h1 className="mt-6 text-4xl font-bold">Import Markaz Excel</h1>
    <p className="my-4 text-slate-600">Drop original Shopify exports from Markaz to create drafts with prices, variants and linked photos. For existing Markaz products only matching variant stock changes. Your covers, markup, titles and publishing choices stay intact.</p>
    <label onDragOver={e=>{e.preventDefault();setOver(true);}} onDragLeave={()=>setOver(false)}
      onDrop={e=>{e.preventDefault();setOver(false);void upload(Array.from(e.dataTransfer.files));}}
      className={"flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-teal-600 p-10 text-center focus-within:ring-2 "+(over?"bg-teal-100":"bg-white")}>
      <UploadCloud size={36} className="text-teal-700"/>
      <strong aria-live="polite">{progress||"Drop Excel files here or click to browse"}</strong>
      <span className="text-sm text-slate-500">.xlsx · 8 MB · up to 500 products per file</span>
      <input type="file" multiple accept=".xlsx" className="sr-only" disabled={!!progress}
        onChange={e=>{void upload(Array.from(e.target.files??[]));e.target.value="";}}/>
    </label>
    <p className="my-5 text-sm">Only confirmed COD listings are imported. For new drafts missing stock starts at zero. On re-upload a blank Variant Inventory Qty keeps the current amount. Enter 0 to mark an item sold out. Use the most recent file. Check stock, photos, delivery fee and price before publishing. Place orders manually in Markaz by SKU.</p>
    {errors.map((error,i)=><p key={i} role="alert" className="text-red-700">{error}</p>)}
    {!!rows.length&&<h2 className="my-4 text-lg font-bold">{rows.filter(r=>r.status==="Draft").length} new drafts · {rows.filter(r=>r.status.startsWith("Stock updated")).length} stock updates · {rows.length} processed</h2>}
    {rows.map((r,i)=><article key={i} className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4">
      <div className="max-w-xl"><strong>{r.title}</strong>
        <p className="text-sm text-slate-600">MKZ-{r.sku} · File price Rs {r.price.toLocaleString()} · {r.variants} variants · {r.images} photos</p></div>
      {r.id?<Link prefetch={false} className="font-bold text-teal-800" href={"/admin/products/"+r.id}>{r.status} · Review →</Link>:<span className="text-amber-800">{r.status}</span>}
    </article>)}
  </main>;
}
