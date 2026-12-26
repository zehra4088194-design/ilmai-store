"use client";
import { useRef,useState } from "react";
import Image from "next/image";
import {useRouter} from "next/navigation";

import {readBusinessImage} from "./readBusinessImage";

type Result={merchant?:string;account:string;amount:number;qrDataUrl:string};
const banks={HABB:"HBL",MUCB:"MCB",MEZN:"Meezan Bank",UNIL:"UBL",ABPA:"Allied Bank",ALFH:"Bank Alfalah",NBPA:"National Bank",SCBL:"Standard Chartered"};
const methods={jazzcash:"JazzCash",easypaisa:"Easypaisa",bank:"Bank transfer"};
type Method=keyof typeof methods;

export function SellerReceiveQr({blocked}:{blocked:boolean}){
  const router=useRouter();
  const [provider,setProvider]=useState<Method>("jazzcash");
  const [business,setBusiness]=useState(false);
  const [source,setSource]=useState<Awaited<ReturnType<typeof readBusinessImage>>|null>(null);
  const [accounts,setAccounts]=useState({bank:"",jazzcash:"",easypaisa:""});
  const [bankCode,setBankCode]=useState("");
  const iban=accounts[provider];
  const [result,setResult]=useState<Result|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const request=useRef("");
  const lock=useRef(false);
  const bank=provider==="bank";
  const field="mt-1 w-full rounded-xl border bg-slate-50 px-4 py-3 font-medium";
  return <div className="grid gap-5 md:grid-cols-2">
    <form id="qr-request" className="rounded-3xl border bg-white p-6 print:hidden" onChange={()=>{setResult(null);setError("");request.current="";}}
      onSubmit={async e=>{
        e.preventDefault();
        if(lock.current || blocked || result || (business && !source))return;
        const data=new FormData(e.currentTarget);
        request.current ||= crypto.randomUUID();
        setBusy(true);lock.current=true;setError("");setResult(null);
        try{
          const response=await fetch("/api/seller/receive-qr",{method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({requestId:request.current,businessPayload:business?source?.payload:undefined,provider,iban:iban.trim(),bank:bank && bankCode?bankCode:undefined,amount:Number(data.get("amount"))})});
          const json=await response.json();
          if(!response.ok) throw Error(json.error||"Check your plan.");
          setResult(json);request.current="";router.refresh();
        }catch(e){setError(e instanceof Error?e.message:"Try again.");}
        finally{setBusy(false);lock.current=false;}
      }}>
      <fieldset disabled={busy || blocked} className="grid gap-4 text-sm font-bold">
        <label>QR type<select className={field} value={business?"business":"personal"} onChange={e=>{
          setBusiness(e.target.value==="business");setSource(null);setProvider("jazzcash");
        }}>
          <option value="personal">Raast · Personal transfer</option>
          <option value="business">JazzCash Business · Merchant QR</option>
        </select></label>
        {business?<div className="grid min-w-0 gap-3 rounded-xl bg-amber-50 p-4">
          <p>Generate a fresh QR for this sale in JazzCash Business. Select its screenshot here.</p>
          <input type="file" aria-label="Business QR screenshot" className="w-full min-w-0 text-xs" accept="image/png,image/jpeg,image/webp" required onChange={async e=>{
            const file=e.target.files?.[0];setSource(null);
            if(!file)return;
            setBusy(true);
            try{setSource(await readBusinessImage(file));}
            catch(err){setError(err instanceof Error?err.message:"Could not read QR.");}
            finally{setBusy(false);}
          }}/>
          <p className="text-xs font-normal">Only QR data is sent. Check the shop and account in your app. Import cannot confirm validity, expiry or payment.</p>
          {source && <p className="break-words">{source.merchant} · Rs. {source.amount.toFixed(2)} · ••••{source.suffix}</p>}
        </div>:<label>Receive via<select className={field} value={provider} onChange={e=>{setProvider(e.target.value as Method);}}>
          <option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option><option value="bank">Bank transfer</option>
        </select></label>}
        {bank && <label>Bank<select className={field} value={bankCode} onChange={e=>{setBankCode(e.target.value);setAccounts({...accounts,bank:""});}}><option value="">Use bank code from IBAN</option>
          {Object.entries(banks).map(([code,label])=><option value={code} key={code}>{label}</option>)}</select></label>}
        <label>{bank?"Bank":methods[provider]} IBAN
          <input className={field} value={iban} required placeholder="PK…" autoComplete="off" spellCheck={false}
            onChange={e=>setAccounts({...accounts,[provider]:e.target.value.toUpperCase()})} maxLength={40}/>
        </label>
        <p className="font-normal text-slate-600">Copy your 24-character IBAN from your {bank?"bank":methods[provider]} app. Check the receiving account before generating. This page keeps each IBAN until you leave or reload.</p>
        {!business && <p className="font-normal text-slate-600">Raast P2P transfer request. For merchant payments use your provider’s Raast P2M service.</p>}
        <label>Amount in PKR<input name="amount" required type="number" min="1" max="9999999999" step="1" className={field} placeholder="350"/></label>
        <button disabled={!!result || (business && !source)} className="rounded-xl bg-teal-700 p-3 text-white disabled:opacity-50">{busy?"Processing…":business?"Show original QR · 1 credit":"Generate QR · 1 credit"}</button>
      </fieldset>
      {result && !blocked && !business && <button className="mt-3 text-sm font-bold text-teal-800" type="button" onClick={()=>setResult(null)}>New request for the same amount</button>}
      {(blocked||error) && <p role="alert" className="mt-3 text-red-700">{blocked?"Expiry or limit reached. Contact admin to renew.":error}</p>}
    </form>
    <section id="seller-qr-print" className="grid content-center justify-items-center gap-3 rounded-3xl border bg-white p-5 text-center">
      {result ? <>
        <header className="w-full border-b pb-4 text-left">
          <p className="break-words text-lg font-bold">{result.merchant ?? methods[provider]}</p>
          <p className="text-sm text-slate-600">{result.merchant?"JazzCash Business · Raast merchant":"Raast · Personal transfer"}</p>
        </header>
        <strong className="text-4xl font-bold">Rs. {result.amount.toLocaleString("en-PK",{minimumFractionDigits:2})}</strong>
        <Image unoptimized width={800} height={800} className="h-auto w-full max-w-[400px]" src={result.qrDataUrl} alt="Payment request QR"/>
        <p className="break-all font-mono">{result.account}</p>
        <p className="text-sm">Scan in a Raast-compatible banking app. Verify the recipient and amount before confirming. Check receipt in the receiving app.</p>
        {!blocked && <button type="button" className="w-full rounded-full bg-neutral-900 px-5 py-4 font-bold text-amber-400 print:hidden" onClick={()=>{
          setResult(null);setSource(null);request.current="";
          const form=document.getElementById("qr-request");
          const file=form?.querySelector("input[type=file]") as HTMLInputElement|null;
          if(file)file.value="";
          const amount=form?.querySelector("input[name=amount]") as HTMLInputElement|null;
          if(amount)amount.value="";
          (file??amount)?.focus();
        }}>{business?"Use a new business QR":"New payment request"} →</button>}
        <div className="flex gap-4 font-bold text-teal-800 print:hidden">
          <a href={result.qrDataUrl} download={provider+"-raast-"+result.amount+".png"}>Download</a>
          <button type="button" onClick={()=>window.print()}>Print</button>
          <button type="button" onClick={()=>navigator.clipboard.writeText(result.account).catch(()=>setError("Select and copy the account manually."))}>Copy</button>
        </div></>:<p>Generate a code to preview it here. Reprinting is free.</p>}
    </section>
    <style jsx global>{`@media print {body * {visibility:hidden} #seller-qr-print,#seller-qr-print * {visibility:visible} #seller-qr-print {position:absolute;inset:0}}`}</style>
  </div>;
}
