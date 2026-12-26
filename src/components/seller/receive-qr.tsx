"use client";
import { useRef,useState } from "react";
import Image from "next/image";
import {useRouter} from "next/navigation";

type Result={kind:string;account:string;amount:number;qrDataUrl:string};
const banks={HABB:"HBL",MUCB:"MCB",MEZN:"Meezan Bank",UNIL:"UBL",ABPA:"Allied Bank",ALFH:"Bank Alfalah",NBPA:"National Bank",SCBL:"Standard Chartered"};
export function SellerReceiveQr({initialMobile,blocked}:{initialMobile:string;blocked:boolean}){
  const router=useRouter();
  const [provider,setProvider]=useState("jazzcash");
  const [iban,setIban]=useState("");
  const [mobile,setMobile]=useState(initialMobile);
  const [result,setResult]=useState<Result|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const request=useRef("");
  const lock=useRef(false);
  const bank=provider==="bank";
  const field="mt-1 w-full rounded-xl border bg-slate-50 px-4 py-3 font-medium";
  return <div className="grid gap-5 md:grid-cols-2">
    <form className="rounded-3xl border bg-white p-6 print:hidden" onChange={()=>{setResult(null);setError("");request.current="";}}
      onSubmit={async e=>{
        e.preventDefault();
        if(lock.current || blocked)return;
        const data=new FormData(e.currentTarget);
        request.current ||= crypto.randomUUID();
        setBusy(true);lock.current=true;setError("");setResult(null);
        try{
          const response=await fetch("/api/seller/receive-qr",{method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({requestId:request.current,provider,iban:iban.trim(),mobile:bank?undefined:mobile,bank:data.get("bank")||undefined,amount:Number(data.get("amount"))})});
          const json=await response.json();
          if(!response.ok) throw Error(json.error||"Check your plan.");
          setResult(json);request.current="";router.refresh();
        }catch(e){setError(e instanceof Error?e.message:"Try again.");}
        finally{setBusy(false);lock.current=false;}
      }}>
      <fieldset disabled={busy || blocked} className="grid gap-4 text-sm font-bold">
        <label>Receive via<select className={field} value={provider} onChange={e=>{setProvider(e.target.value);setMobile("");setIban("");}}>
          <option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option><option value="bank">Bank transfer</option>
        </select></label>
        {bank?<label>Bank<select className={field} name="bank"><option value="">Use bank code from IBAN</option>
          {Object.entries(banks).map(([code,label])=><option value={code} key={code}>{label}</option>)}</select></label>:
          <label>Wallet number<input className={field} value={mobile} onChange={e=>setMobile(e.target.value)} required inputMode="tel" placeholder="03XXXXXXXXX"/></label>}
        <label>{bank?"Pakistan IBAN":"Wallet IBAN for Raast (optional)"}<input value={iban} onChange={e=>setIban(e.target.value)} className={field} required={bank} placeholder="PK…" autoComplete="off" maxLength={40}/></label>
        <p className="font-normal text-slate-600">{!bank && "Number only gives a manual transfer details QR unless a confirmed JazzCash mapping exists. "}With an IBAN, Raast uses the IBAN as the destination. Verify it in your app first.</p>
        <label>Amount in PKR<input name="amount" required type="number" min="1" max="9999999999" step="1" className={field} placeholder="350"/></label>
        <button disabled={!!result} className="rounded-xl bg-teal-700 p-3 text-white disabled:opacity-50">{busy?"Generating…":"Generate QR · 1 credit"}</button>
      </fieldset>
      {result && !blocked && <button className="mt-3 text-sm font-bold text-teal-800" type="button" onClick={()=>setResult(null)}>New request for the same amount</button>}
      {(blocked||error) && <p role="alert" className="mt-3 text-red-700">{blocked?"Expiry or limit reached. Contact admin to renew.":error}</p>}
    </form>
    <section id="seller-qr-print" className="grid content-center justify-items-center gap-3 rounded-3xl border bg-white p-5 text-center">
      {result ? <>
        <strong className="text-xl">{result.kind==="details"?"Manual transfer · "+provider:result.kind==="raast"?"Raast P2P":"JazzCash"} · Rs. {result.amount.toLocaleString("en-PK")}</strong>
        <Image unoptimized width={800} height={800} className="w-72" src={result.qrDataUrl} alt="Payment request QR"/>
        <p className="break-all font-mono">{result.account}</p>
        <p className="text-sm">{result.kind==="details"?"Scan with your camera to read details, then transfer manually.":"Scan in a compatible app. "} Verify recipient and amount before sending. Confirm receipt in your app.</p>
        <div className="flex gap-4 font-bold text-teal-800 print:hidden">
          <a href={result.qrDataUrl} download={result.kind+"-"+result.amount+".png"}>Download</a>
          <button type="button" onClick={()=>window.print()}>Print</button>
          <button type="button" onClick={()=>navigator.clipboard.writeText(result.account).catch(()=>setError("Select and copy the account manually."))}>Copy</button>
        </div></>:<p>Generate a code to preview it here. Reprinting is free.</p>}
    </section>
    <style jsx global>{`@media print {body * {visibility:hidden} #seller-qr-print,#seller-qr-print * {visibility:visible} #seller-qr-print {position:absolute;inset:0}}`}</style>
  </div>;
}
