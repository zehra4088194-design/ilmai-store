"use client";
import {useState,useRef} from "react";
import Image from "next/image";
import {useRouter} from "next/navigation";

type Result={qrDataUrl:string;amount:number;mobile:string;remembered:boolean};

export function SellerReceiveQr({initialMobile,blocked}:{initialMobile:string;blocked:boolean}){
  const [mobile,setMobile]=useState(initialMobile);
  const [confirm,setConfirm]=useState(false);
  const [result,setResult]=useState<Result|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const request=useRef("");
  const lock=useRef(false);
  const amount=useRef<HTMLInputElement>(null);
  const router=useRouter();
  const field="mt-2 w-full rounded-xl border bg-slate-50 p-3 font-medium";
  return <div className="grid gap-5 md:grid-cols-2">
    <form className="rounded-3xl border bg-white p-6 print:hidden" onChange={()=>{
      setResult(null);setError("");request.current="";
    }} onSubmit={async e=>{
      e.preventDefault();
      if(blocked||result||lock.current)return;
      const form=new FormData(e.currentTarget);
      lock.current=true;setBusy(true);setError("");
      try{
        request.current ||= crypto.randomUUID();
        const response=await fetch("/api/seller/receive-qr",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({mobile,iban:form.get("iban")||undefined,amount:Number(form.get("amount")),requestId:request.current})});
        const data=await response.json();
        if(!response.ok){
          if(data.error==="Confirm your own JazzCash IBAN once.")setConfirm(true);
          throw Error(data.error||"QR unavailable.");
        }
        setMobile(data.mobile);setResult(data);setConfirm(false);request.current="";router.refresh();
      }catch(e){setError(e instanceof Error?e.message:"Try again.");}
      finally{lock.current=false;setBusy(false);}
    }}>
      <fieldset disabled={blocked||busy} className="grid gap-4 text-sm font-bold">
        <label>JazzCash mobile number<input className={field} value={mobile} required inputMode="tel" maxLength={24}
          placeholder="03XXXXXXXXX" onChange={e=>{setMobile(e.target.value);setConfirm(false);}}/></label>
        {confirm && <label>Confirm your JazzCash IBAN once<input className={field} name="iban" required maxLength={40} autoComplete="off" placeholder="PK…"/>
          <span className="mt-2 block font-normal">Copy from JazzCash. The final 10 digits must match your mobile number. Check the recipient in the app before use.</span></label>}
        <label>Amount in PKR<input ref={amount} name="amount" className={field} required type="number" min={1} max={9999999999} step={1} placeholder="400"/></label>
        <p className="font-normal text-slate-600">Your receiving details are saved for future requests. Confirm each payment in JazzCash.</p>
        <button disabled={!!result} className="rounded-xl bg-teal-700 p-3 text-white disabled:opacity-50">{busy?"Generating…":"Generate QR · 1 credit"}</button>
      </fieldset>
      {(error||blocked)&&<p role="alert" className="mt-3 text-red-700">{blocked?"Expiry or limit reached. Contact admin to renew.":error}</p>}
    </form>
    <section id="seller-qr-print" className="grid content-center justify-items-center gap-3 rounded-3xl border bg-white p-5 text-center">
      {result?<><p className="text-lg font-bold">JazzCash · {result.mobile}</p>
        <strong className="text-4xl">Rs. {result.amount.toLocaleString("en-PK",{minimumFractionDigits:2})}</strong>
        <Image unoptimized width={800} height={800} className="h-auto w-full max-w-[400px]" src={result.qrDataUrl} alt="JazzCash payment request"/>
        <p>Verify the recipient and amount in JazzCash. Expires at 11:59 pm Pakistan time today.</p>
        {!result.remembered&&<p role="alert">QR ready. Receiving details could not be saved.</p>}
        <div className="flex gap-5 font-bold print:hidden">
          <a href={result.qrDataUrl} download={"jazzcash-"+result.amount+".png"}>Download</a>
          <button type="button" onClick={()=>window.print()}>Print</button>
        </div>
        {!blocked&&<button className="w-full rounded-full bg-neutral-900 p-4 font-bold text-amber-400 print:hidden" onClick={()=>{
          setResult(null);if(amount.current){amount.current.value="";amount.current.focus();}
        }}>Generate a new QR →</button>}
      </>:<p>Enter the amount to create a JazzCash QR.</p>}
    </section>
    <style jsx global>{`@media print {body * {visibility:hidden} #seller-qr-print,#seller-qr-print * {visibility:visible} #seller-qr-print {position:absolute;inset:0}}`}</style>
  </div>;
}
