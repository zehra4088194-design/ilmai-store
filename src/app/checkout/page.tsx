import Link from "next/link";
import { CartService } from "@/services/CartService";
import { CheckoutOptions } from "@/components/checkout/CheckoutOptions";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter } from "@/components/store/store-footer";
import { canCollect } from "@/lib/cod";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const cart = await CartService.getCurrentCart();
  const enabled = process.env.COD_ENABLED === "true";
  return <main className="store-shell">
    <StoreHeader />
    <div className="store-container py-10 sm:py-14">
      <span className="eyebrow">Pakistan · Cash on delivery</span>
      <h1 className="section-title mb-8 mt-3">Checkout</h1>
      {!cart?.items.length ? <div className="empty-state">
        <h2>Your basket is empty.</h2>
        <Link href="/store" className="gold-btn mt-6 inline-flex min-h-12 px-6">Browse the store</Link>
      </div> : !enabled || !canCollect(cart.subtotal.currency,cart.items) ? <div className="rounded-3xl border bg-white p-7">
        <p>{enabled ? "Only printed notes, books and physical items priced in PKR can be delivered. Remove other items from your cart to continue." : "Cash on delivery is temporarily unavailable. Your cart is saved."}</p>
        <Link href="/cart" className="gold-btn mt-6 inline-flex min-h-12 px-6">Review cart</Link>
      </div> : <CheckoutOptions cart={cart} />}
    </div>
    <StoreFooter />
  </main>;
}
