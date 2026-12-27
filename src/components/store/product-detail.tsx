"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AppWindow, BadgeCheck, BookOpen, Download, Facebook, Minus, Plus, Share2, ShieldCheck, Star, Store, Truck, Twitter } from "lucide-react";
import type { Product, ProductVariant } from "@/types/domain";
import { AddToBagButton } from "@/components/store/add-to-bag-button";
import { WishlistButton } from "@/components/store/wishlist-button";
import { NotifyMeButton } from "@/components/store/notify-me-button";
import { formatMoney, isNotesOrderSlug, NOTES_DELIVERY_TIERS, OTHER_CITY_NOTES_DELIVERY_TIERS } from "@/lib/pricing";
import { PHYSICAL_GOODS_ENABLED } from "@/constants/product";

const money = formatMoney;

export function ProductDetail({ product, isWishlisted = false, isLoggedIn = false }: { product: Product; isWishlisted?: boolean; isLoggedIn?: boolean }) {
  const [variant, setVariant] = useState<ProductVariant | undefined>(product.variants.find((v) => v.isDefault) ?? product.variants[0]);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const router = useRouter();
  const [buying, setBuying] = useState(false);
  const images = product.media.filter((item) => item.mediaType !== "digital_file");
  const price = variant?.price ?? product.basePrice;
  const compareAt = product.compareAtPrice && product.compareAtPrice.amountMinor > price.amountMinor ? product.compareAtPrice : undefined;
  const digital = ["digital", "course", "notes", "test_series"].includes(product.productType);
  const isAppProduct = product.productType === "app";
  // ilmai.study print-on-demand copies (see isNotesOrderSlug) don't have a flat delivery fee —
  // it scales with how many copies end up in the order (computeShippingMinor at checkout), so
  // this shows the tier schedule instead of a single misleading "Free"/flat figure up front.
  const isNotesOrder = isNotesOrderSlug(product.slug);
  const freeDelivery = !isNotesOrder && product.deliveryFee.amountMinor === 0;
  // Stock only applies to shippable variants — digital variants never
  // carry an inventory row, so stockQuantity stays undefined for them.
  const trackingStock = variant?.requiresShipping && variant.stockQuantity !== undefined;
  const outOfStock = trackingStock && variant!.stockQuantity! <= 0;
  const lowStock = trackingStock && !outOfStock && variant!.stockQuantity! <= (variant!.lowStockThreshold ?? 5);

  // Swipe left/right on the main image to move between photos on touch devices.
  const touchStartX = useRef<number | null>(null);
  const SWIPE_THRESHOLD = 40;
  function onImageTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  }
  function onImageTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null || !images.length) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < SWIPE_THRESHOLD) return;
    setActiveImage((current) => {
      const next = delta < 0 ? current + 1 : current - 1;
      return (next + images.length) % images.length;
    });
  }

  function shareTo(network: "facebook" | "twitter" | "native") {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    if (network === "native") {
      if (typeof navigator.share === "function") {
        navigator.share({ title: product.title, url }).catch(() => {});
      } else if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url).catch(() => {});
      }
      return;
    }
    const shareUrl =
      network === "facebook"
        ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`
        : `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(product.title)}`;
    window.open(shareUrl, "_blank", "noopener,noreferrer,width=600,height=520");
  }

  const bullets = useMemo(() => [
    product.productType === "app" ? "Free download — no purchase or payment needed." : product.productType === "service" ? "Enter any supported whole-rupee amount and refresh the payment QR instantly." : "Complete, topic-wise coverage — nothing skipped.",
    product.productType === "app" ? "Direct download link — one click and you're ready to install." : product.productType === "service" ? "Generate, download and print QRs for your own verified JazzCash account." : "Easy to learn and revise before exams.",
    product.productType === "app"
      ? "Works on its supported platform; check the description for system requirements."
      : product.productType === "service"
        ? "Portal access is linked to your IlmAI Store account after verified payment."
        : digital || !PHYSICAL_GOODS_ENABLED
          ? "Instant access after successful payment."
          : "Made for delivery within Pakistan.",
    product.productType === "app" ? "Provided and verified by the IlmAI Store team." : product.productType === "service" ? "JazzCash merchant onboarding and receiving ID verification are required." : "Follows the latest board/curriculum syllabus.",
  ], [digital, product.productType]);

  return (
    <div className="grid grid-cols-1 gap-7 lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-12 lg:[&>div:first-child]:sticky lg:[&>div:first-child]:top-44">
      <div>
        <div
          className="relative aspect-square touch-pan-y overflow-hidden rounded-2xl border border-[var(--border)] bg-gradient-to-br from-[var(--brand-primary)] via-[#5b21b6] to-[var(--chrome-strong)]"
          onTouchStart={onImageTouchStart}
          onTouchEnd={onImageTouchEnd}
        >
          {images.length ? (
            <Image unoptimized={product.fulfillmentMode==="hhc" || product.fulfillmentMode==="markaz"} src={images[activeImage]?.url ?? ""} alt={images[activeImage]?.altText ?? product.title} fill priority sizes="(min-width: 1024px) 45vw, 100vw" className="select-none object-cover" draggable={false} />
          ) : (
            <div className="grid h-full place-items-center">
              {isAppProduct ? <AppWindow size={110} strokeWidth={1} className="text-white/25" /> : <BookOpen size={110} strokeWidth={1} className="text-white/25" />}
            </div>
          )}
          <WishlistButton
            productId={product.id}
            initialSaved={isWishlisted}
            isLoggedIn={isLoggedIn}
            size={17}
            className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/90"
            unsavedColorClass="text-[var(--foreground)]"
          />
          {images.length > 1 && (
            <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-1.5 sm:hidden">
              {images.map((_, i) => (
                <span key={i} className={`h-1.5 rounded-full transition-all ${i === activeImage ? "w-4 bg-white" : "w-1.5 bg-white/50"}`} />
              ))}
            </div>
          )}
        </div>

        <div className="mt-3 flex gap-3 overflow-x-auto">
          {(images.length ? images : [null, null, null]).map((media, index) => (
            <button
              key={media?.id ?? index}
              onClick={() => setActiveImage(index)}
              className={`relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border-2 bg-[var(--gray)] ${index === activeImage ? "border-[var(--brand-primary)]" : "border-[var(--border)]"}`}
            >
              {media ? <Image unoptimized={product.fulfillmentMode==="hhc" || product.fulfillmentMode==="markaz"} src={media.url} alt={media.altText ?? product.title} fill sizes="64px" className="object-cover" /> : isAppProduct ? <AppWindow size={20} className="text-[var(--foreground)]/25" /> : <BookOpen size={20} className="text-[var(--foreground)]/25" />}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-black uppercase tracking-[.12em] text-[var(--muted)]">{product.productType.replaceAll("_", " ")}</p>
        <h1 className="mt-2 text-3xl font-black leading-tight tracking-[-.03em] text-[var(--foreground)] sm:text-4xl">{product.title}</h1>

        <div className="mt-3 flex items-center gap-4 text-sm">
          <div className="rating-row">{Array.from({ length: 5 }).map((_, i) => <Star key={i} size={15} fill="currentColor" />)}</div>
          <span className="text-[var(--muted)]">New listing</span>
        </div>

        <div className="mt-5 flex flex-wrap items-baseline gap-3">
          {!isAppProduct && compareAt && <span className="text-lg font-bold text-[#94A3B8] line-through">{money(compareAt)}</span>}
          {!isAppProduct && <span className="text-4xl font-black tracking-[-.03em] text-[var(--foreground)]">{money(price)}</span>}
          {digital && <span className="rounded-full bg-[var(--success-soft)] px-3 py-1.5 text-[10px] font-black uppercase tracking-[.1em] text-[var(--brand-primary)]">Instant access</span>}
          {isAppProduct && <span className="rounded-full bg-[var(--brand-secondary)] px-3 py-1.5 text-[10px] font-black uppercase tracking-[.1em] text-white">Free App</span>}
        </div>
        <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[.1em] text-[var(--brand-primary)]">
          {product.productType === "app"
            ? <><Download size={13} /> Direct download — no payment required</>
            : product.productType === "service"
            ? <><ShieldCheck size={13} /> Account portal access after verified payment</>
            : digital || !PHYSICAL_GOODS_ENABLED
            ? <><Download size={13} /> Instant digital delivery</>
            : isNotesOrder
              ? <><Truck size={13} /> From {NOTES_DELIVERY_TIERS[0].label} in Lahore · {OTHER_CITY_NOTES_DELIVERY_TIERS[0].label} elsewhere</>
              : freeDelivery
                ? <><Truck size={13} /> Free delivery on this order</>
                : <><Truck size={13} /> Delivery: {money(product.deliveryFee)}</>}
        </p>
        {isNotesOrder && (
          <p className="mt-1 text-xs text-[var(--muted)]">
            Lahore: 299 for 1–5 · 499 for 6–10 · 699 for 11+ copies · Other cities: 399 for 1–5 · 599 for 6–10 · 699 for 11+
          </p>
        )}
        {trackingStock && (
          outOfStock
            ? <><p className="mt-2 text-xs font-black uppercase tracking-[.1em] text-red-600">Out of stock</p><NotifyMeButton variantId={variant!.id} /></>
            : <p className={`mt-2 text-xs font-black uppercase tracking-[.1em] ${lowStock ? "text-amber-600" : "text-[var(--muted)]"}`}>{lowStock ? `Only ${variant!.stockQuantity} left in stock` : `${variant!.stockQuantity} in stock`}</p>
        )}

        {product.description && <p className="mt-5 text-[15px] leading-7 text-[var(--muted)]">{product.description}</p>}

        <div className="mt-6 grid gap-2.5">
          {bullets.map((item) => (
            <div key={item} className="flex items-start gap-2.5 text-sm leading-6 text-[var(--muted)]">
              <BadgeCheck size={16} className="mt-0.5 shrink-0 text-[var(--brand-primary)]" /> {item}
            </div>
          ))}
        </div>

        {product.variants.length > 1 && (
          <div className="mt-7">
            <p className="mb-2.5 text-xs font-black uppercase tracking-[.12em] text-[var(--muted)]">Choose an option</p>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((v) => (
                <button key={v.id} onClick={() => setVariant(v)} className={`rounded-full border px-4 py-2 text-sm font-bold transition ${variant?.id === v.id ? "border-[var(--brand-primary)] bg-[#0B1D3A] text-white" : "bg-white text-[var(--foreground)] hover:border-[rgba(124,58,237,.35)]"}`}>
                  {v.name} · {money(v.price)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-7 grid gap-3 sm:flex sm:flex-wrap sm:items-center">
          {isAppProduct ? (
            <button
              type="button"
              onClick={() => {
                if (product.downloadLink && typeof window !== "undefined") {
                  window.open(product.downloadLink, "_blank");
                }
              }}
              className="gold-btn min-h-[46px] w-full px-6 sm:flex-1 flex items-center justify-center gap-2"
            >
              <Download size={18} />
              Download App
            </button>
          ) : product.productType === "service" && !isLoggedIn ? (
            <div className="w-full rounded-2xl bg-[var(--gray)] p-4">
              <p className="text-sm font-bold text-[var(--foreground)]">Sign in is required to purchase account-based service access.</p>
              <Link href="/login" className="gold-btn mt-3 inline-flex min-h-11 px-5 text-sm">Sign in to continue</Link>
            </div>
          ) : <>
          <div className="qty-stepper">
            <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label="Decrease quantity"><Minus size={14} /></button>
            <span>{quantity}</span>
            <button type="button" onClick={() => setQuantity((q) => Math.min(99, q + 1))} aria-label="Increase quantity"><Plus size={14} /></button>
          </div>
          <AddToBagButton
            variantId={variant?.id}
            quantity={quantity}
            label={outOfStock ? "Out of stock" : "Add to Basket"}
            disabled={outOfStock}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border-2 sm:flex-1 border-[var(--brand-primary)] px-6 text-sm font-black text-[var(--foreground)] transition hover:bg-[var(--brand-primary)] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
          />
          <button
            type="button"
            disabled={!variant?.id || buying || outOfStock}
            onClick={async () => {
              if (!variant?.id) return;
              setBuying(true);
              try {
                const response = await fetch("/api/cart", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ variantId: variant.id, quantity }),
                });
                if (!response.ok) throw new Error("Could not add this item to your bag.");
                router.push("/checkout");
              } finally {
                setBuying(false);
              }
            }}
            className="gold-btn min-h-[46px] w-full px-6 sm:flex-1"
          >
            {buying ? "Preparing…" : outOfStock ? "Out of stock" : "Buy Now"}
          </button>
          </>}
        </div>

        {!!product.categories.length && (
          <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold text-[var(--foreground)]">Categories:</span>
            {product.categories.map((c) => (
              <Link key={c.id} href={`/store?category=${encodeURIComponent(c.slug)}`} className="rounded-full bg-[var(--gray)] px-3 py-1 text-xs font-bold text-[var(--brand-primary)] hover:bg-[var(--success-soft)]">{c.name}</Link>
            ))}
          </div>
        )}

        <div className="mt-4 flex items-center gap-3 text-sm text-[var(--muted)]">
          <span className="font-bold text-[var(--foreground)]">Share:</span>
          <button type="button" onClick={() => shareTo("facebook")} aria-label="Share on Facebook" className="icon-button h-9 w-9"><Facebook size={14} /></button>
          <button type="button" onClick={() => shareTo("twitter")} aria-label="Share on Twitter" className="icon-button h-9 w-9"><Twitter size={14} /></button>
          <button type="button" onClick={() => shareTo("native")} aria-label="Share this product" className="icon-button h-9 w-9"><Share2 size={14} /></button>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2">
          <div className="detail-trust"><ShieldCheck size={16} /><span>Secure</span></div>
          <div className="detail-trust"><BadgeCheck size={16} /><span>Official</span></div>
          <div className="detail-trust">{product.productType === "service" ? <Store size={16} /> : isAppProduct ? <Download size={16} /> : digital ? <Download size={16} /> : <Truck size={16} />}<span>{product.productType === "service" ? "Portal" : isAppProduct ? "Download" : digital ? "Instant" : "Delivery"}</span></div>
        </div>
      </div>
    </div>
  );
}
