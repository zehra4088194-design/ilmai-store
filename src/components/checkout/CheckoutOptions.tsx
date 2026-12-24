"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { Check, Clipboard, CreditCard, Loader2, Smartphone, Truck, WalletCards } from "lucide-react";
import { MANUAL_PAYMENT_OPTIONS, SUPPORT_WHATSAPP_NUMBER } from "@/constants/manual-payment";
import { SAFEPAY_ENABLED } from "@/constants/order";
import { siteConfig } from "@/config/site";
import { getRecaptchaToken } from "@/lib/recaptcha-client";
import { cardProcessingFeeMinor, computeShippingMinor, hasNotesItems, manualPaymentTotalPkr, NOTES_DELIVERY_TIERS, OTHER_CITY_NOTES_DELIVERY_TIERS, STUDY_BASKET_DISCOUNT_PERCENT, studyBasketDiscountMinor } from "@/lib/pricing";
import { canCollect } from "@/lib/cod";
import type { Cart } from "@/types/domain";

type Props = {
  codEnabled?: boolean;
  cart: Cart;
  exchangeRate: number;
};

type PaymentMethod = "cod" | "jazzcash" | "safepay";

function ManualPaymentProofForm({ orderId }: { orderId: string }) {
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [proof, setProof] = useState<File | null>(null);

  async function submit() {
    setLoading(true);
    setError(null);
    try {
      let body: BodyInit;
      if (proof) { const form = new FormData(); form.append("transactionReference", reference); form.append("proof", proof); body = form; }
      else body = JSON.stringify({ transactionReference: reference });
      const response = await fetch(`/api/orders/${orderId}/manual-payment${proof ? "/proof" : ""}`, { method: "POST", headers: proof ? undefined : { "Content-Type": "application/json" }, body });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Payment proof could not be submitted.");
      setSubmitted(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Payment proof could not be submitted.");
    } finally {
      setLoading(false);
    }
  }

  return <div className="mt-4 rounded-2xl border bg-white p-4"><p className="text-sm font-bold text-[#0B1D3A]">Payment proof</p>{submitted ? <p className="mt-2 text-sm text-[#194edb]">Transaction reference submitted. Support can now verify your payment.</p> : <><label className="mt-3 block text-sm font-semibold">JazzCash transaction ID<input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="e.g. 123456789" className="mt-2 w-full rounded-xl border px-4 py-3 font-normal outline-none focus:border-[#0F766E]" /></label><label className="mt-3 block text-sm font-semibold">Screenshot or receipt <span className="font-normal text-[#64748B]">(optional)</span><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setProof(event.target.files?.[0] ?? null)} className="mt-2 block w-full text-sm font-normal" /></label><button type="button" disabled={loading || reference.trim().length < 3} onClick={submit} className="mt-3 rounded-full bg-[#D4AF37] px-4 py-2.5 text-sm font-bold text-[#0B1D3A] transition hover:bg-[#B8952E] disabled:opacity-50">{loading ? "Submitting..." : "Submit proof"}</button>{error && <p className="mt-2 text-sm text-red-700">{error}</p>}</>}</div>;
}

export function CheckoutOptions({ cart, exchangeRate, codEnabled }: Props) {
  const [reference] = useState(() => crypto.randomUUID());
  const codEligible = codEnabled && canCollect(cart.subtotal.currency, cart.items);
  const requiresShipping = useMemo(() => cart.items.some((item) => ["physical", "book"].includes(item.productType)), [cart.items]);
  const [country, setCountry] = useState("PK");
  const [customerPhone, setCustomerPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [city, setCity] = useState("");
  const [otherCity, setOtherCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("jazzcash");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState("");
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardLoading, setCardLoading] = useState(false);
  const [walletOrderNumber, setWalletOrderNumber] = useState<string | null>(null);
  const [walletOrderId, setWalletOrderId] = useState<string | null>(null);
  const [walletOrderLoading, setWalletOrderLoading] = useState(false);
  const [walletOrderError, setWalletOrderError] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscountMinor, setCouponDiscountMinor] = useState<number | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const selectedCity = city === "__other__" ? otherCity.trim() : city.trim();
  const hasNoteItems = hasNotesItems(cart.items);
  const basketDiscountMinor = studyBasketDiscountMinor(cart.items, cart.subtotal.amountMinor);
  const effectiveCouponDiscountMinor = Math.min(couponDiscountMinor ?? 0, Math.max(0, cart.subtotal.amountMinor - basketDiscountMinor));
  const deliveryMinor = useMemo(() => computeShippingMinor(cart.items, selectedCity), [cart.items, selectedCity]);
  const cardFeeMinorValue = cardProcessingFeeMinor(cart.subtotal.currency, exchangeRate);
  const cardFeePkr = cardFeeMinorValue / 100;
  const cardAvailable = SAFEPAY_ENABLED && cart.subtotal.currency.toUpperCase() === "PKR";
  const noteDeliveryTiers = selectedCity.toLocaleLowerCase() === "lahore" ? NOTES_DELIVERY_TIERS : OTHER_CITY_NOTES_DELIVERY_TIERS;
  const wallet = MANUAL_PAYMENT_OPTIONS[0];

  async function applyCoupon() {
    if (!couponCode.trim()) return;
    setCouponLoading(true);
    setCouponError(null);
    try {
      const response = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: couponCode.trim() }),
      });
      const data = await response.json() as { discountMinor?: number; error?: string };
      if (!response.ok || data.discountMinor === undefined) throw new Error(data.error || "Coupon could not be applied.");
      setCouponDiscountMinor(data.discountMinor);
    } catch (error) {
      setCouponDiscountMinor(null);
      setCouponError(error instanceof Error ? error.message : "Coupon could not be applied.");
    } finally {
      setCouponLoading(false);
    }
  }

  function removeCoupon() {
    setCouponCode("");
    setCouponDiscountMinor(null);
    setCouponError(null);
  }

  // Re-derives the wallet total client-side once a coupon is applied — the
  // server-computed `totalPkr` prop only knows about subtotal + shipping
  // (the coupon can't be known until the shopper types it in here), so this
  // mirrors POST /api/checkout/jazzcash and OrderService's server-side total.
  const effectiveTotalPkr = useMemo(() => {
    const netMinor = Math.max(0, cart.subtotal.amountMinor - basketDiscountMinor - effectiveCouponDiscountMinor + deliveryMinor);
    if (method === "cod") return netMinor / 100;
    return manualPaymentTotalPkr(netMinor, cart.subtotal.currency, exchangeRate);
  }, [method, basketDiscountMinor, effectiveCouponDiscountMinor, cart.subtotal.amountMinor, cart.subtotal.currency, deliveryMinor, exchangeRate]);
  const cardTotalPkr = effectiveTotalPkr + cardFeePkr;

  useEffect(() => {
    if (country !== "PK" || method !== "jazzcash" || (requiresShipping && !selectedCity)) {
      setQrDataUrl(null);
      return;
    }

    const controller = new AbortController();
    setQrDataUrl(null);
    setQrError(null);
    // A stale order tied to a previous total/cart snapshot must not be
    // reused once the amount being scanned changes.
    setWalletOrderNumber(null);
    setWalletOrderId(null);
    setWalletOrderError(null);
    fetch(`/api/payments/jazzcash-qr?amount=${effectiveTotalPkr}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as { qrDataUrl?: string; error?: string };
        if (!response.ok || !data.qrDataUrl) throw new Error(data.error || "QR code could not be generated.");
        setQrDataUrl(data.qrDataUrl);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setQrError(error instanceof Error ? error.message : "QR code could not be generated.");
      });

    return () => controller.abort();
  }, [country, method, effectiveTotalPkr, requiresShipping, selectedCity]);

  const amountLabel = useMemo(() => `PKR ${new Intl.NumberFormat("en-PK").format(effectiveTotalPkr)}`, [effectiveTotalPkr]);
  const whatsappHref = `https://wa.me/${SUPPORT_WHATSAPP_NUMBER.replace(/\D/g, "")}?text=${encodeURIComponent(
    walletOrderNumber
      ? `JazzCash payment sent for order ${walletOrderNumber}, ${amountLabel}. My registered email is ${email}. Here is the transaction screenshot:`
      : `JazzCash payment for ${amountLabel}. My registered email is `,
  )}`;

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(wallet.number);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  async function confirmWalletPayment() {
    if (!email) { setWalletOrderError("Enter the email you want this order registered under."); return; }
    if (!customerPhone) { setWalletOrderError("Enter a phone number so we can reach you about this order."); return; }
    if (requiresShipping && (!fullName || !phone || !line1 || !selectedCity || !postalCode)) { setWalletOrderError("Enter your complete shipping address, including the city code / postal code."); return; }
    setWalletOrderError(null);
    setWalletOrderLoading(true);
    try {
      const recaptchaToken = await getRecaptchaToken("checkout");
      const response = await fetch(method === "cod" ? "/api/checkout/cod" : "/api/checkout/jazzcash", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": method === "cod" ? reference : crypto.randomUUID() },
        body: JSON.stringify({ cartId: cart.id, customerEmail: email, customerPhone, recaptchaToken: recaptchaToken ?? undefined, ...(couponDiscountMinor ? { couponCode: couponCode.trim() } : {}), ...(requiresShipping ? { shippingAddress: { fullName, phone, line1, city: selectedCity, postalCode, country: "PK" } } : {}) }),
      });
      const data = await response.json() as { orderId?: string; orderNumber?: string; error?: string };
      if (!response.ok || !data.orderNumber) throw new Error(data.error || "Order could not be recorded.");
      if (method === "cod") {
        window.location.assign("/checkout/receipt/" + data.orderId);
        return;
      }
      setWalletOrderNumber(data.orderNumber);
      setWalletOrderId(data.orderId ?? null);
    } catch (error) {
      setWalletOrderError(error instanceof Error ? error.message : "Order could not be recorded.");
    } finally {
      setWalletOrderLoading(false);
    }
  }

  async function startCardCheckout() {
    if (!customerPhone) { setCardError("Enter a phone number so we can reach you about this order."); return; }
    if (requiresShipping && (!fullName || !phone || !line1 || !selectedCity || !postalCode)) { setCardError("Enter your complete shipping address, including the city code / postal code."); return; }
    setCardError(null);
    setCardLoading(true);
    try {
      const recaptchaToken = await getRecaptchaToken("checkout");
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ cartId: cart.id, customerEmail: email, customerPhone, recaptchaToken: recaptchaToken ?? undefined, ...(couponDiscountMinor ? { couponCode: couponCode.trim() } : {}), ...(requiresShipping ? { shippingAddress: { fullName, phone, line1, city: selectedCity, postalCode, country: "PK" } } : {}) }),
      });
      const data = await response.json() as { session?: { checkoutUrl?: string }; error?: string };
      if (!response.ok) throw new Error(data.error || "Card checkout could not be started.");
      if (data.session?.checkoutUrl) window.location.assign(data.session.checkoutUrl);
      else throw new Error("Card checkout did not return a checkout URL.");
    } catch (error) {
      setCardError(error instanceof Error ? error.message : "Card checkout could not be started.");
    } finally {
      setCardLoading(false);
    }
  }

  return <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_.8fr]">
    <section className="rounded-[22px] border bg-white p-6 shadow-sm sm:p-8">
      <div className="flex items-start justify-between gap-5">
        <div><p className="text-xs font-bold uppercase tracking-[.2em] text-[#194edb]">Payment details</p><h1 className="display-font mt-2 text-4xl text-[#0B1D3A]">Choose how to pay.</h1></div>
        <WalletCards className="text-[#194edb]" size={28}/>
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-bold text-[#0B1D3A]">Billing country<select value={country} onChange={(event) => { setCountry(event.target.value); if (SAFEPAY_ENABLED && event.target.value !== "PK") setMethod("safepay"); }} className="mt-2 w-full rounded-xl border bg-white px-4 py-3 font-normal outline-none focus:border-[#0F766E]"><option value="PK">Pakistan</option><option value="AE">United Arab Emirates</option><option value="US">United States</option><option value="OTHER">Other</option></select></label>
        <label className="block text-sm font-bold text-[#0B1D3A]">Phone number<input type="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="03xx xxxxxxx" className="mt-2 w-full rounded-xl border bg-white px-4 py-3 font-normal outline-none focus:border-[#0F766E]"/><span className="mt-1 block text-xs font-normal text-[#64748B]">So we can reach you about this order.</span></label>
      </div>
      {requiresShipping && <div className="mt-6 rounded-2xl border bg-[#F1F5F9] p-4"><div className="flex items-start justify-between gap-4"><div><p className="text-sm font-bold text-[#0B1D3A]">Shipping address</p><p className="mt-1 text-xs leading-5 text-[#64748B]">{hasNoteItems ? "Printed notes delivery depends on your city and total number of notes." : "Enter your Pakistan delivery details so we can calculate shipping."}</p></div><Truck size={18} className="text-[#194edb]" /></div><div className="mt-3 grid gap-3 sm:grid-cols-2"><input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name" className="rounded-xl border bg-white px-4 py-3"/><input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number" className="rounded-xl border bg-white px-4 py-3"/><input value={line1} onChange={(e) => setLine1(e.target.value)} placeholder="Address" className="rounded-xl border bg-white px-4 py-3 sm:col-span-2"/><select value={city} onChange={(e) => setCity(e.target.value)} className="rounded-xl border bg-white px-4 py-3"><option value="">Select city</option><option value="Lahore">Lahore</option><option value="Karachi">Karachi</option><option value="Rawalpindi">Rawalpindi</option><option value="Islamabad">Islamabad</option><option value="Faisalabad">Faisalabad</option><option value="Multan">Multan</option><option value="Gujranwala">Gujranwala</option><option value="Sialkot">Sialkot</option><option value="Bahawalpur">Bahawalpur</option><option value="Sargodha">Sargodha</option><option value="Hyderabad">Hyderabad</option><option value="Peshawar">Peshawar</option><option value="Quetta">Quetta</option><option value="Abbottabad">Abbottabad</option><option value="__other__">Other city</option></select>{city === "__other__" && <input value={otherCity} onChange={(e) => setOtherCity(e.target.value)} placeholder="Enter your city" className="rounded-xl border bg-white px-4 py-3"/>}<input value={postalCode} onChange={(e) => setPostalCode(e.target.value)} placeholder="City code / postal code" className="rounded-xl border bg-white px-4 py-3"/></div>{hasNoteItems && <div className="mt-3 rounded-xl border border-[#0F766E]/20 bg-white px-4 py-3 text-xs leading-5 text-[#475569]"><strong className="text-[#0B1D3A]">{selectedCity ? `${selectedCity}: ` : "Delivery: "}</strong>{selectedCity ? `${noteDeliveryTiers[0].label} for 1–5 notes · ${noteDeliveryTiers[1].label} for 6–10 · ${noteDeliveryTiers[2].label} for 11+` : "Select your city to calculate note delivery."}</div>}</div>}
      <div className="mt-6 rounded-2xl border bg-[#F1F5F9] p-4">
        <p className="text-sm font-bold text-[#0B1D3A]">Coupon code</p>
        {couponDiscountMinor ? (
          <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-[#0F766E]/30 bg-white px-4 py-3">
            <span className="text-sm font-bold text-[#194edb]"><Check size={14} className="mr-1.5 inline" />{couponCode.trim().toUpperCase()} applied</span>
            <button type="button" onClick={removeCoupon} className="text-xs font-bold text-[#64748B] underline">Remove</button>
          </div>
        ) : (
          <div className="mt-2 flex gap-2">
            <input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="Enter code" className="min-w-0 flex-1 rounded-xl border bg-white px-4 py-3 font-normal outline-none focus:border-[#0F766E]"/>
            <button type="button" disabled={couponLoading || !couponCode.trim()} onClick={applyCoupon} className="shrink-0 rounded-xl bg-[#0B1D3A] px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{couponLoading ? <Loader2 size={16} className="animate-spin"/> : "Apply"}</button>
          </div>
        )}
        {couponError && <p className="mt-2 text-sm text-red-700">{couponError}</p>}
      </div>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {country === "PK" && <button type="button" onClick={() => setMethod("jazzcash")} className={`rounded-2xl border p-4 text-left ${method === "jazzcash" ? "border-blue-600 bg-blue-50" : "bg-white"}`}><div className="flex items-center gap-3"><Smartphone size={19} className="text-[#194edb]"/><span className="font-bold">JazzCash</span></div><p className="mt-2 text-sm text-[#64748B]">Exact order total · no card processing fee</p></button>}
        {codEligible && country === "PK" && <button type="button" aria-pressed={method === "cod"} onClick={() => setMethod("cod")} className="rounded-2xl border p-4 text-left aria-pressed:border-blue-600 aria-pressed:bg-blue-50"><span className="flex items-center gap-3 font-bold"><Truck size={19}/>Cash on delivery</span><span className="mt-2 block text-sm">Pay the courier in PKR</span></button>}
        {/* Kill switch — flip SAFEPAY_ENABLED back to true in constants/order.ts to bring this back. */}
        {cardAvailable && <button type="button" onClick={() => setMethod("safepay")} className={`rounded-2xl border p-4 text-left ${method === "safepay" ? "border-blue-600 bg-blue-50" : "bg-white"}`}><div className="flex items-center gap-3"><CreditCard size={19} className="text-[#194edb]"/><span className="font-bold">Card checkout</span></div><p className="mt-2 text-sm text-[#64748B]">Secure Safepay checkout · +$0.50 card fee</p></button>}
      </div>
      {!SAFEPAY_ENABLED && country !== "PK" ? (
        <div className="mt-8 rounded-3xl bg-[#F1F5F9] p-5 text-center">
          <p className="text-sm font-bold text-[#0B1D3A]">Card checkout is unavailable for this order.</p>
          <p className="mt-2 text-sm leading-6 text-[#64748B]">This checkout uses PKR pricing for card payments and is not available for this order. Please choose JazzCash in Pakistan when available, or email <a className="font-bold text-[#194edb]" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a> for help.</p>
        </div>
      ) : method === "cod" && country === "PK" ? (
        <div className="mt-6 grid gap-4 rounded-2xl bg-blue-50 p-5">
          <label>Email for your order<input className="store-input mt-2 w-full" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
          <p>Have PKR {effectiveTotalPkr.toFixed(2)} ready on delivery. Use a Pakistani mobile number.</p>
          {couponDiscountMinor !== null && <p>Remove the coupon or use prepaid checkout.</p>}
          {walletOrderError && <p role="alert" className="text-red-700">{walletOrderError}</p>}
          <button className="gold-btn min-h-12" disabled={walletOrderLoading || couponDiscountMinor !== null} onClick={confirmWalletPayment}>{walletOrderLoading ? "Placing order…" : "Place cash order"}</button>
        </div>
      ) : method === "jazzcash" && country === "PK" ? <div className="mt-8 rounded-3xl bg-[#F1F5F9] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-[#64748B]">Send exactly</p><p className="mt-1 text-3xl font-black text-[#0B1D3A]">{amountLabel}</p></div><span className="rounded-full bg-[#0F766E] px-3 py-1 text-xs font-bold text-white">Exact order total</span></div>
        <div className="mt-5 grid place-items-center rounded-2xl bg-white p-4"><div className="grid aspect-square w-full max-w-64 place-items-center rounded-lg bg-white p-2">{qrDataUrl ? <><span className="sr-only">Payment QR code</span><Image src={qrDataUrl} alt={`JazzCash QR for ${amountLabel}`} width={256} height={256} unoptimized className="h-auto w-full max-w-64"/></> : <div className="grid aspect-square w-full max-w-64 place-items-center text-center text-sm text-[#64748B]">{qrError ? qrError : <Loader2 className="animate-spin"/>}</div>}</div></div>
        <div className="mt-5 rounded-2xl border bg-white p-4"><p className="text-xs font-bold uppercase tracking-widest text-[#64748B]">JazzCash wallet</p><p className="mt-2 font-bold text-[#0B1D3A]">{wallet.accountName}</p><div className="mt-2 flex items-center justify-between gap-3"><span className="text-lg font-black tracking-wider text-[#194edb]">{wallet.number}</span><button type="button" onClick={copyNumber} className="inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-bold">{copied ? <Check size={14}/> : <Clipboard size={14}/>} {copied ? "Copied" : "Copy"}</button></div></div>
        <p className="mt-5 text-sm leading-6 text-[#64748B]">After sending the payment, confirm below so we can register your order, then share the transaction screenshot with support. A team member will verify it manually and activate your order.</p>
        {!walletOrderNumber ? <div className="mt-4"><label className="block text-sm font-bold">Email for your order<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="mt-2 w-full rounded-xl border bg-white px-4 py-3 font-normal outline-none focus:border-[#0F766E]"/></label><button type="button" disabled={walletOrderLoading || !email} onClick={confirmWalletPayment} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#0B1D3A] px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{walletOrderLoading && <Loader2 size={16} className="animate-spin"/>} I&apos;ve sent the payment</button>{walletOrderError && <p className="mt-3 text-sm text-red-700">{walletOrderError}</p>}</div> : <div className="mt-4"><p className="rounded-2xl border border-[#0F766E]/30 bg-white px-4 py-3 text-sm font-bold text-[#0B1D3A]"><Check size={14} className="mr-2 inline text-[#194edb]"/>Order {walletOrderNumber} recorded — now send proof on WhatsApp.</p><a href={whatsappHref} target="_blank" rel="noreferrer" className="mt-4 inline-flex rounded-full bg-[#0B1D3A] px-5 py-3 text-sm font-bold text-white">Send proof on WhatsApp</a></div>}
      </div> : <div className="mt-8 rounded-3xl bg-[#F1F5F9] p-5"><div className="mb-4 rounded-2xl border border-[#0F766E]/20 bg-white px-4 py-3 text-sm text-[#475569]"><span className="font-bold text-[#0B1D3A]">Card processing fee:</span> $0.50 (about PKR {new Intl.NumberFormat("en-PK").format(cardFeePkr)})</div><label className="block text-sm font-bold">Email for your order<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="mt-2 w-full rounded-xl border bg-white px-4 py-3 font-normal outline-none focus:border-[#0F766E]"/></label><button type="button" disabled={cardLoading || !email} onClick={startCardCheckout} className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#0B1D3A] px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{cardLoading && <Loader2 size={16} className="animate-spin"/>} Continue with card</button>{cardError && <p className="mt-3 text-sm text-red-700">{cardError}</p>}</div>}
      <p className="mt-6 text-xs leading-5 text-[#64748B]">Need help? Email <a className="font-bold text-[#194edb]" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a>.</p>
    </section>
    {walletOrderId && <ManualPaymentProofForm orderId={walletOrderId} />}
    <aside className="h-fit rounded-[22px] border bg-[#08152e] lg:sticky lg:top-44 p-6 text-white sm:p-8"><p className="text-xs font-bold uppercase tracking-[.2em] text-[#194edb]">Your order</p><div className="mt-6 grid gap-4">{cart.items.map((item) => <div key={item.id} className="flex justify-between gap-4 text-sm"><span className="min-w-0 break-words text-[#B9C4E0]">{item.productTitle} × {item.quantity}</span><span className="shrink-0 font-bold">{item.unitPrice.currency} {(item.unitPrice.amountMinor * item.quantity / 100).toFixed(2)}</span></div>)}{basketDiscountMinor > 0 && <div className="flex justify-between gap-4 text-sm"><span className="text-[#B9C4E0]">Study basket ({STUDY_BASKET_DISCOUNT_PERCENT}% off)</span><span className="font-bold text-[#4ADE80]">&minus;{cart.subtotal.currency} {(basketDiscountMinor / 100).toFixed(2)}</span></div>}{requiresShipping && <div className="flex justify-between gap-4 text-sm"><span className="text-[#B9C4E0]">Delivery</span><span className="font-bold">{deliveryMinor ? `${cart.subtotal.currency} ${(deliveryMinor / 100).toFixed(2)}` : "Free"}</span></div>}{method === "safepay" && cardFeePkr > 0 ? <div className="flex justify-between gap-4 text-sm"><span className="text-[#B9C4E0]">Card processing fee</span><span className="font-bold">PKR ${(cardFeePkr).toFixed(2)}</span></div> : null}{effectiveCouponDiscountMinor > 0 ? <div className="flex justify-between gap-4 text-sm"><span className="text-[#B9C4E0]">Coupon ({couponCode.trim().toUpperCase()})</span><span className="font-bold text-[#4ADE80]">&minus;{cart.subtotal.currency} {(effectiveCouponDiscountMinor / 100).toFixed(2)}</span></div> : null}</div><div className="mt-6 border-t border-white/20 pt-5"><div className="flex justify-between text-sm text-[#B9C4E0]"><span>{method === "safepay" ? "Card total" : method === "cod" ? "Due on delivery" : "JazzCash total"}</span><span>PKR</span></div><div className="mt-2 text-3xl font-black">{new Intl.NumberFormat("en-PK").format(method === "safepay" ? cardTotalPkr : effectiveTotalPkr)}</div><p className="mt-3 text-xs leading-5 text-[#B9C4E0]">{method === "cod" ? "No advance transfer required." : "JazzCash uses the displayed total."}</p></div></aside>
  </div>;
}
