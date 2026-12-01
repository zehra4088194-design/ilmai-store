"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, Clipboard, Download, Loader2, Printer, QrCode } from "lucide-react";

export function SellerReceiveQr({ initialMobile }: { initialMobile: string }) {
  const [mobile, setMobile] = useState(initialMobile);
  const [amount, setAmount] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [shownMobile, setShownMobile] = useState(initialMobile);
  const [shownAmount, setShownAmount] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const sequence = useRef(0);

  useEffect(() => {
    const current = ++sequence.current;
    const trimmed = mobile.trim();
    if (!trimmed || !amount) {
      setQrDataUrl(null);
      setLoading(false);
      setError(null);
      return;
    }
    if (!/^\d+$/.test(amount) || !Number.isSafeInteger(Number(amount)) || Number(amount) <= 0) {
      setQrDataUrl(null);
      setLoading(false);
      setError("Sirf poora rupaya likho, jaise 350.");
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      fetch("/api/seller/receive-qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(amount), mobile: trimmed }),
        signal: controller.signal,
      }).then(async (response) => {
        const result = await response.json() as { qrDataUrl?: string; mobile?: string; error?: string };
        if (!response.ok || !result.qrDataUrl) throw new Error(result.error || "QR could not be generated.");
        if (sequence.current !== current) return;
        setQrDataUrl(result.qrDataUrl);
        setShownMobile(result.mobile || trimmed);
        setShownAmount(amount);
      }).catch((reason: unknown) => {
        if (!controller.signal.aborted && sequence.current === current) {
          setQrDataUrl(null);
          setError(reason instanceof Error ? reason.message : "QR could not be generated.");
        }
      }).finally(() => {
        if (sequence.current === current) setLoading(false);
      });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [amount, mobile]);

  async function copyNumber() {
    if (!shownMobile) return;
    try {
      await navigator.clipboard.writeText(shownMobile);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Number copy nahi hua. Select karke copy kar lo.");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_.8fr]">
      <section id="seller-qr-print" className="rounded-3xl border bg-white p-5 shadow-sm sm:p-8">
        <p className="text-xs font-black uppercase tracking-[.12em] text-[#64748B] print:hidden">Counter</p>
        <h2 className="mt-1 text-2xl font-black print:hidden">Price likho, QR foran ban jayega</h2>
        <label className="mt-5 grid gap-2 text-sm font-bold print:hidden">
          JazzCash number
          <input
            inputMode="tel"
            autoComplete="tel"
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
            placeholder="03XXXXXXXXX"
            className="rounded-2xl border-2 border-[#0F766E]/20 bg-[#F8FAFC] px-4 py-4 text-2xl font-black tracking-wide outline-none focus:border-[#0F766E]"
          />
        </label>
        <label className="mt-4 flex items-center rounded-2xl border-2 border-[#0F766E]/25 bg-[#F8FAFC] px-4 focus-within:border-[#0F766E] print:hidden">
          <span className="mr-3 text-lg font-black text-[#0F766E]">Rs.</span>
          <input
            aria-label="Payment amount in whole rupees"
            inputMode="numeric"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))}
            placeholder="0"
            className="min-w-0 flex-1 bg-transparent py-4 text-4xl font-black outline-none"
          />
        </label>
        <div className="mt-4 flex flex-wrap gap-2 print:hidden">
          {[100, 250, 500, 1000, 2000].map((value) => (
            <button key={value} type="button" onClick={() => setAmount(String(value))} className="rounded-full border px-4 py-2 text-xs font-bold hover:border-[#0F766E]">
              Rs. {value.toLocaleString("en-PK")}
            </button>
          ))}
        </div>
        <div className="mt-6 grid min-h-[320px] place-items-center rounded-3xl bg-[#F1F5F9] p-5">
          {loading ? (
            <div className="text-center text-sm font-semibold text-[#64748B]">
              <Loader2 size={30} className="mx-auto animate-spin text-[#0F766E]" />
              <span className="mt-3 block">QR ban raha hai…</span>
            </div>
          ) : error ? (
            <p role="alert" className="max-w-sm text-center text-sm font-semibold text-red-700">{error}</p>
          ) : qrDataUrl ? (
            <div className="text-center">
              <p className="mb-2 text-sm font-bold text-[#64748B] print:hidden">
                Scan to pay <span className="text-[#0B1D3A]">Rs. {Number(shownAmount).toLocaleString("en-PK")}</span>
              </p>
              <Image src={qrDataUrl} alt={`JazzCash payment QR for Rs. ${shownAmount}`} width={800} height={800} unoptimized className="mx-auto aspect-square w-64 rounded-xl bg-white p-3 sm:w-80 print:w-[360px]" />
              <p className="mt-3 text-sm font-black">{shownMobile}</p>
              <p className="mt-1 text-xs font-bold text-[#64748B]">Rs. {Number(shownAmount).toLocaleString("en-PK")} · JazzCash · aaj raat 11:59 PKT tak</p>
            </div>
          ) : (
            <div className="text-center text-sm font-semibold text-[#64748B]">
              <QrCode size={38} className="mx-auto text-[#0F766E]" />
              <p className="mt-3">Number aur price likho. QR yahin aa jayega.</p>
            </div>
          )}
        </div>
        <div className="mt-5 flex flex-wrap gap-3 print:hidden">
          {qrDataUrl && (
            <a download={`jazzcash-${shownAmount}.png`} href={qrDataUrl} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0F766E] px-4 text-sm font-bold text-white">
              <Download size={15} /> Download QR
            </a>
          )}
          <button type="button" onClick={() => window.print()} disabled={!qrDataUrl} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold disabled:opacity-40">
            <Printer size={15} /> Print
          </button>
        </div>
      </section>
      <aside className="h-fit rounded-3xl border bg-white p-5 shadow-sm sm:p-7 print:hidden">
        <p className="text-xs font-black uppercase tracking-[.12em] text-[#0F766E]">Dukaan pe kaise use karein</p>
        <ol className="mt-4 grid gap-3 text-sm leading-6 text-[#334155]">
          <li><span className="font-black">1.</span> Apna JazzCash number save ho jata hai jab pehla QR banta hai.</li>
          <li><span className="font-black">2.</span> Customer ke saamne sirf price badlo. QR usi waqt update ho jata hai, IlmAI wale dynamic QR ki tarah.</li>
          <li><span className="font-black">3.</span> Scan ke baad JazzCash screen pe naam aur price check karo, phir pay.</li>
        </ol>
        {shownMobile && (
          <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-[#F1F5F9] p-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-[#64748B]">Receiving number</p>
              <p className="mt-1 text-lg font-black tracking-wide">{shownMobile}</p>
            </div>
            <button type="button" onClick={copyNumber} className="grid h-10 w-10 place-items-center rounded-xl border bg-white" aria-label="Copy JazzCash number">
              {copied ? <Check size={17} /> : <Clipboard size={17} />}
            </button>
          </div>
        )}
        <p className="mt-4 text-xs leading-5 text-[#64748B]">Yeh QR store order se alag hai. Paisa seedha is number pe aata hai, usi format se jo IlmAI ka JazzCash QR use karta hai. Customer se kehna ke pay karne se pehle screen pe naam match kare.</p>
      </aside>
      <style jsx global>{`@media print { body * { visibility: hidden !important; } #seller-qr-print, #seller-qr-print * { visibility: visible !important; } #seller-qr-print { position: fixed; inset: 0; display: grid; align-content: center; border: 0; box-shadow: none; background: white; } }`}</style>
    </div>
  );
}
