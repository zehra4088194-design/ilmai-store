"use client";

import { useState, type FormEvent } from "react";
import { Truck } from "lucide-react";
import { getTurnstileToken } from "@/lib/recaptcha-client";
import { pakistaniMobile } from "@/lib/cod";
import { computeShippingMinor, formatMoney, hasNotesItems, studyBasketDiscountMinor } from "@/lib/pricing";
import type { Cart } from "@/types/domain";

export function CheckoutOptions({ cart }: { cart: Cart }) {
  const [reference] = useState(() => crypto.randomUUID());
  const [city, setCity] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const money = (amountMinor: number) => formatMoney({ amountMinor, currency: cart.subtotal.currency });
  const discount = studyBasketDiscountMinor(cart.items, cart.subtotal.amountMinor);
  const shipping = computeShippingMinor(cart.items, city.trim());
  const pendingCity = hasNotesItems(cart.items) && !city.trim();
  const total = cart.subtotal.amountMinor - discount + shipping;

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const phone = value("phone");
    if (!pakistaniMobile(phone)) return setError("Enter a Pakistani mobile number, e.g. 0300 1234567.");
    const shippingAddress = {
      fullName: value("fullName"), phone, line1: value("line1"),
      city: value("city"), postalCode: value("postalCode"), country: "PK"
    };
    if (Object.values(shippingAddress).some(field => !field)) return setError("Complete your delivery address.");
    const customerEmail = value("email");
    setBusy(true);
    setError("");
    try {
      const turnstileToken = await getTurnstileToken("checkout");
      const response = await fetch("/api/checkout/cod", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": reference },
        body: JSON.stringify({ cartId: cart.id, customerEmail, customerPhone: phone, shippingAddress, turnstileToken: turnstileToken ?? undefined })
      });
      const result = await response.json();
      if (!response.ok || !result.orderId) throw new Error(result.error || "Could not place order.");
      window.location.assign("/checkout/receipt/" + result.orderId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please retry your order.");
      setBusy(false);
    }
  }

  return <form onSubmit={placeOrder} className="grid items-start gap-6 lg:grid-cols-[1fr_.8fr]">
    <fieldset disabled={busy} className="grid min-w-0 gap-5 rounded-3xl border bg-white p-5 text-sm font-semibold sm:grid-cols-2 sm:p-8">
      <h2 className="text-xl font-bold sm:col-span-2">Delivery details</h2>
      <label className="grid gap-2">Full name<input required className="store-input w-full" name="fullName" autoComplete="name" maxLength={120}/></label>
      <label className="grid gap-2">Mobile number<input required className="store-input w-full" type="tel" name="phone" autoComplete="tel" placeholder="03XX XXXXXXX" maxLength={20}/></label>
      <label className="grid gap-2 sm:col-span-2">Email for order updates<input required className="store-input w-full" name="email" type="email" autoComplete="email"/></label>
      <label className="grid gap-2 sm:col-span-2">Street address<input required className="store-input w-full" name="line1" autoComplete="address-line1" placeholder="House, street, area and nearby landmark" maxLength={200}/></label>
      <label className="grid gap-2">City<input required className="store-input w-full" name="city" autoComplete="address-level2" value={city} onChange={e=>setCity(e.target.value)} maxLength={100}/></label>
      <label className="grid gap-2">Postal code<input required className="store-input w-full" name="postalCode" autoComplete="postal-code" maxLength={20}/></label>
    </fieldset>
    <aside className="grid gap-4 rounded-3xl bg-[#08152e] p-6 text-sm text-white sm:p-8">
      <h2 className="text-xl font-bold">Order summary</h2>
      {cart.items.map(item=><div className="flex justify-between gap-4" key={item.id}>
        <span className="min-w-0 break-words">{item.productTitle} × {item.quantity}<small className="block text-slate-300">{item.variantName}{item.apnaDispatch?" · ApnaDropship":""}{item.hhcDispatch?" · HHC":""}</small></span>
        <span className="shrink-0">{money(item.unitPrice.amountMinor * item.quantity)}</span>
      </div>)}
      {discount > 0 && <div className="flex justify-between text-green-300">Basket discount<span>−{money(discount)}</span></div>}
      <div className="flex justify-between">Delivery<span>{pendingCity ? "Enter city" : money(shipping)}</span></div>
      <div aria-live="polite" className="flex justify-between border-t border-white/20 pt-5 text-lg font-bold">Total due<span>{pendingCity ? "Awaiting city" : money(total)}</span></div>
      <div className="flex items-center gap-3 rounded-xl bg-white/10 p-4"><Truck aria-hidden="true"/><div><strong>Cash on delivery</strong><p>Pay the courier when your parcel arrives.</p></div></div>
      {cart.items.some(i=>i.apnaDispatch) && <p className="text-sm text-blue-100">{cart.items.some(i=>i.hhcDispatch)?"Check out HHC and ApnaDropship items separately.":"After approval, ApnaDropship receives your delivery details for its items. Pay only the order total across all parcels."}</p>}
      {cart.items.some(i=>i.hhcDispatch) && <p className="text-sm text-blue-100">HHC will receive your delivery details and ship its items directly. Parcels may arrive separately. Pay only the order total across all parcels.</p>}
      {error && <p role="alert" className="text-red-200">{error}</p>}
      <button disabled={busy} className="min-h-12 rounded-xl bg-blue-600 px-4 font-bold text-white hover:bg-blue-700 disabled:opacity-60">{busy ? "Placing order…" : "Place COD order"}</button>
    </aside>
  </form>;
}
