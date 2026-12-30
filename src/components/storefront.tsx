"use client";

import { collectionUrl, combineProducts, lineage } from "@/lib/collections";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  AppWindow,
  ArrowRight,
  BookOpen,
  Boxes,
  Clock,
  Cloud,
  Download,
  GraduationCap,
  Headphones,
  Layers3,
  ChevronRight,
  ChevronLeft,
  ShieldCheck,
  Smartphone,
  Truck,
} from "lucide-react";
import type { Banner, Category, Product } from "@/types/domain";
import { AddToBagButton } from "@/components/store/add-to-bag-button";
import { WishlistButton } from "@/components/store/wishlist-button";
import { StoreFooter } from "@/components/store/store-footer";
import { StoreHeader } from "@/components/store/store-header";
import { Reveal } from "@/components/store/reveal";
import { formatMoney } from "@/lib/pricing";
import { PHYSICAL_GOODS_ENABLED } from "@/constants/product";
import { DEFAULT_EXCHANGE_RATE_SETTINGS } from "@/lib/platform-settings/types";

type PaginationInfo = {
  page: number;
  pageSize: number;
  total: number;
  categorySlug?: string;
  search?: string;
  productType?: string;
};

type Props = {
  products: Product[];
  banners?: Banner[];
  featured?: Product[];
  categories?: Category[];
  initialSearch?: string;
  catalogMode?: boolean;
  usdToPkr?: number;
  wishlistProductIds?: string[];
  isLoggedIn?: boolean;
  pagination?: PaginationInfo;
};

/** Builds a /store?... link for a given page, preserving the current search/category. */
function pageHref(pagination: PaginationInfo, page: number): string {
  const params = new URLSearchParams();
  if (pagination.search) params.set("search", pagination.search);
  if (pagination.categorySlug) params.set("category", pagination.categorySlug);
  if (pagination.productType) params.set("type", pagination.productType);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/store?${qs}` : "/store";
}

const money = formatMoney;

function defaultVariant(product: Product) {
  return product.variants.find((v) => v.isDefault) ?? product.variants[0];
}

function primaryImage(product: Product) {
  return product.media.find((m) => m.isPrimary) ?? product.media[0];
}

function isDigital(product: Product) {
  return ["digital", "course", "notes", "test_series"].includes(
    product.productType,
  );
}

function isApp(product: Product) {
  return product.productType === "app";
}

// Category color-coding (design spec §8) — a stable hash-free mapping by
// slug for known categories, with a small rotation for anything custom an
// admin/seller adds later so it still looks intentional rather than gray.
const CATEGORY_COLOR: Record<string, string> = {
  books: "chip-blue",
  notes: "chip-mint",
  courses: "chip-lavender",
  "test-series": "chip-sky",
  digital: "chip-lavender",
  bundles: "chip-peach",
};
const COLOR_ROTATION = [
  "chip-blue",
  "chip-mint",
  "chip-lavender",
  "chip-sky",
  "chip-peach",
];
function categoryChipClass(slug: string | undefined, fallbackIndex = 0) {
  if (slug && CATEGORY_COLOR[slug]) return CATEGORY_COLOR[slug];
  return COLOR_ROTATION[fallbackIndex % COLOR_ROTATION.length];
}

// Missing-photo placeholder tile — rotated per the same chip color so a grid
// of un-photographed products reads as varied, not a wall of navy blocks.
const PLACEHOLDER_GRADIENT: Record<string, string> = {
  "chip-blue": "from-[var(--brand-secondary)] to-[var(--brand-primary)]",
  "chip-mint": "from-[var(--brand-accent)] to-[var(--success)]",
  "chip-lavender": "from-[#a78bfa] to-[var(--brand-primary)]",
  "chip-sky": "from-[var(--brand-secondary)] to-[#0284c7]",
  "chip-peach": "from-[#fdba74] to-[#f97316]",
  "chip-navy": "from-[var(--chrome)] to-[#302758]",
};
function placeholderGradient(chip: string | undefined) {
  return (
    (chip && PLACEHOLDER_GRADIENT[chip]) ||
    "from-[var(--brand-secondary)] to-[var(--brand-primary)]"
  );
}

const CATEGORY_ICONS: Record<string, typeof BookOpen> = {
  books: BookOpen,
  notes: Layers3,
  courses: GraduationCap,
  "test-series": Clock,
  bundles: Boxes,
  digital: Cloud,
};
const FALLBACK_ICONS = [BookOpen, Layers3, GraduationCap, Clock, Boxes, Cloud];

/** Compact by design (spec §9) — this is a marketplace grid, not a hero card. */
function ProductCard({
  product,
  index,
  saved,
  isLoggedIn,
}: {
  product: Product;
  index: number;
  saved: boolean;
  isLoggedIn: boolean;
}) {
  const image = primaryImage(product);
  const variant = defaultVariant(product);
  const price = variant?.price ?? product.basePrice;
  const compareAt =
    product.compareAtPrice &&
    product.compareAtPrice.amountMinor > price.amountMinor
      ? product.compareAtPrice
      : undefined;
  const digital = isDigital(product);
  const app = isApp(product);
  const category = product.categories[0];
  const chip = categoryChipClass(category?.slug, index);
  const outOfStock = variant?.requiresShipping && variant.inStock === false;

  return (
    <article
      className="product-card-grid group relative overflow-hidden animate-pop-in"
      style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
    >
      <Link
        href={`/store/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-[var(--gray)]"
      >
        {image ? (
          <Image
            unoptimized={
              product.fulfillmentMode === "hhc" ||
              product.fulfillmentMode === "apna" ||
              product.fulfillmentMode === "markaz"
            }
            src={image.url}
            alt={image.altText ?? product.title}
            fill
            sizes="(min-width: 1280px) 22vw, (min-width: 640px) 30vw, 45vw"
            className="object-cover transition duration-500 group-hover:scale-[1.05]"
          />
        ) : (
          <div
            className={`absolute inset-0 grid place-items-center bg-gradient-to-br ${placeholderGradient(chip)}`}
          >
            {app ? (
              <AppWindow size={48} strokeWidth={1} className="text-white/35" />
            ) : (
              <BookOpen size={48} strokeWidth={1} className="text-white/35" />
            )}
          </div>
        )}
        <WishlistButton
          size={17}
          productId={product.id}
          initialSaved={saved}
          isLoggedIn={isLoggedIn}
          className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-white/90 shadow-sm"
        />
        {digital && (
          <span className="badge badge-digital absolute left-2 top-2">
            Digital
          </span>
        )}
        {app && (
          <span className="badge absolute left-2 top-2 bg-[var(--brand-secondary)]">
            App
          </span>
        )}
        {outOfStock && (
          <span className="badge absolute left-2 top-2 bg-[var(--chrome)] text-white">
            Out of stock
          </span>
        )}
      </Link>

      <div className="card-copy">
        <span
          className={`chip ${chip} inline-block rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.06em]`}
        >
          {category?.name ?? product.productType.replaceAll("_", " ")}
        </span>
        <Link href={`/store/${product.slug}`}>
          <h3 className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--foreground)] sm:text-sm">
            {product.title}
          </h3>
        </Link>
        {!app && (
          <div className="mt-1.5 flex flex-wrap items-baseline gap-1.5">
            <span className="text-sm font-bold text-[var(--foreground)] sm:text-[15px]">
              {money(price)}
            </span>
            {compareAt && (
              <span className="text-[11px] font-medium text-[#94a3b8] line-through">
                {money(compareAt)}
              </span>
            )}
          </div>
        )}
        {app ? (
          <button
            onClick={() => {
              if (product.downloadLink && typeof window !== "undefined") {
                window.open(product.downloadLink, "_blank");
              }
            }}
            className="gold-btn mt-2.5 h-9 w-full text-[12px]"
          >
            Download
          </button>
        ) : product.productType === "service" && !isLoggedIn ? (
          <Link
            href="/login"
            className="gold-btn mt-2.5 h-9 w-full text-[12px]"
          >
            Sign in to buy
          </Link>
        ) : (
          <AddToBagButton
            variantId={variant?.id}
            label={outOfStock ? "Out of stock" : "Add to basket"}
            disabled={outOfStock}
            className="gold-btn mt-2.5 h-9 w-full text-[12px] disabled:cursor-not-allowed"
          />
        )}
      </div>
    </article>
  );
}

function FilterSidebar({
  categories,
  activeCategory,
  search,
  minPrice,
  maxPrice,
  price,
  onPrice,
  appsMode = false,
}: {
  categories: Category[];
  activeCategory: string | null;
  search?: string;
  minPrice: number;
  maxPrice: number;
  price: number;
  onPrice: (n: number) => void;
  appsMode?: boolean;
}) {
  return (
    <aside className="hidden w-full shrink-0 lg:block lg:w-64">
      <div className="filter-card">
        <p className="filter-heading">Categories</p>
        <Link className={`filter-check-row ${!activeCategory && !appsMode ? "active" : ""}`} href={collectionUrl(undefined, search)}>
          All Products
        </Link>
        <Link
          href="/store?type=app"
          className={`filter-check-row ${appsMode ? "active" : ""}`}
        >
          Software
        </Link>
        {categories.map((c) => (
          <Link
            key={c.id}
            href={collectionUrl(c.slug, search)}
            aria-current={activeCategory === c.id ? "page" : undefined}
            style={{paddingLeft: 14 + 14 * Math.min(4, lineage(categories,c).length-1)}}
            className={`filter-check-row ${activeCategory === c.id ? "active" : ""}`}
          >
            {c.name}
          </Link>
        ))}
      </div>

      {!appsMode && (
        <div className="filter-card mt-4">
          <p className="filter-heading">Filter by Price</p>
          <input
            type="range"
            min={minPrice}
            max={maxPrice}
            value={price}
            onChange={(e) => onPrice(Number(e.target.value))}
            className="w-full accent-[var(--brand-primary)]"
          />
          <div className="mt-2 flex items-center justify-between text-xs font-bold text-[var(--muted)]">
            <span>PKR {minPrice}</span>
            <span>PKR {price}</span>
          </div>
        </div>
      )}

      <div className="filter-card mt-4">
        <p className="filter-heading">Why shop with us</p>
        <div className="grid gap-3 text-xs leading-5 text-[var(--muted)]">
          <div className="flex items-center gap-2">
            <ShieldCheck size={15} className="text-[var(--brand-primary)]" />{" "}
            Secure checkout
          </div>
          {PHYSICAL_GOODS_ENABLED ? (
            <div className="flex items-center gap-2">
              <Truck size={15} className="text-[var(--brand-primary)]" />{" "}
              Delivery across Pakistan
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-[var(--brand-primary)]" />{" "}
              Verified content
            </div>
          )}
          <div className="flex items-center gap-2">
            <Download size={15} className="text-[var(--brand-primary)]" />{" "}
            Instant digital access
          </div>
        </div>
      </div>
    </aside>
  );
}

export function Storefront({
  products,
  banners,
  featured = [],
  categories = [],
  initialSearch = "",
  catalogMode = false,
  usdToPkr = DEFAULT_EXCHANGE_RATE_SETTINGS.usdToPkr,
  wishlistProductIds = [],
  isLoggedIn = false,
  pagination,
}: Props) {
  const selected = categories.find(c => c.slug === pagination?.categorySlug);
  const activeCategory = selected?.id ?? null;
  const children = selected ? categories.filter(c => c.parentId === selected.id) : [];
  const siblings = selected?.parentId ? categories.filter(c => c.parentId === selected.parentId && c.id !== selected.id) : [];
  const [extra, setExtra] = useState<Product[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [loaded, setLoaded] = useState(1);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const sentinel = useRef<HTMLButtonElement>(null);
  const continuous = Boolean(selected && pagination?.page === 1);
  const hasMore = continuous && !exhausted && !!pagination && loaded * pagination.pageSize < pagination.total;
  useEffect(() => {
    if (!hasMore || !sentinel.current || failed || busy || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) sentinel.current?.click();
    }, {rootMargin:"300px"});
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, loaded, failed, busy]);

  async function loadMore() {
    if (!pagination || !selected || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const params = new URLSearchParams({categorySlug:selected.slug, page:String(loaded+1),pageSize:String(pagination.pageSize)});
      if (pagination.search) params.set("search", pagination.search);
      if (pagination.productType) params.set("productType", pagination.productType);
      const response = await fetch("/api/products?" + params);
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!Array.isArray(data.items)) throw new Error();
      // Unpublished or removed products can shrink the collection while it is open.
      if (data.items.length < pagination.pageSize) setExhausted(true);
      setExtra(old => combineProducts(old, data.items));
      setLoaded(loaded+1);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  const shown = useMemo(() => combineProducts(products, extra), [products, extra]);
  const appsMode = pagination?.productType === "app";
  const [slide, setSlide] = useState(0);
  const hero = banners?.[0];
  const picks = Array.from(
    new Map([...featured, ...products].map((p) => [p.id, p])).values(),
  )
    .filter((p) => primaryImage(p)?.url)
    .slice(0, 3);
  const wishlistSet = useMemo(
    () => new Set(wishlistProductIds),
    [wishlistProductIds],
  );

  // The slider filters across every product regardless of currency, so it
  // needs one common unit to compare in — convert every price to a PKR
  // rupee figure (using the live USD/PKR rate) instead of treating a USD
  // product's raw amountMinor as if it were already PKR.
  const pkrPrice = useMemo(
    () => (p: Product) => {
      const rupees = p.basePrice.amountMinor / 100;
      return Math.round(
        p.basePrice.currency === "USD" ? rupees * usdToPkr : rupees,
      );
    },
    [usdToPkr],
  );

  const maxPrice = useMemo(() => Math.max(1000, ...shown.map(pkrPrice)), [shown, pkrPrice]);
  const [limit, setPrice] = useState<number | null>(null);
  const price = limit ?? maxPrice;
  const visibleProducts = shown.filter(p => pkrPrice(p) <= price);

  const current = slide > 0 ? picks[slide - 1] : undefined;
  const go = (direction: number) =>
    setSlide((slide + direction + picks.length + 1) % (picks.length + 1));
  const shortcuts = [
    { name: "Study notes", href: "/store/ilm-ai-notes", Icon: Layers3 },
    ...(PHYSICAL_GOODS_ENABLED
      ? [
          {
            name: "Accessories",
            href: categories.some(c => c.slug === "accessories") ? collectionUrl("accessories") : "/store?type=physical",
            Icon: Headphones,
          },
        ]
      : []),
    { name: "Software", href: "/store?type=app", Icon: AppWindow },
    ...categories
      .filter(
        (c) => !["notes", "apps", "software", "accessories"].includes(c.slug),
      )
      .map((c, i) => ({
        name: c.name,
        href: "/store?category=" + encodeURIComponent(c.slug),
        Icon:
          CATEGORY_ICONS[c.slug] ??
          FALLBACK_ICONS[i % FALLBACK_ICONS.length] ??
          BookOpen,
      })),
    { name: "International", href: "/international", Icon: Cloud },
  ];

  const productGrid = (
    <section className={`store-container ${catalogMode ? "pt-10" : "mt-10"}`}>
      {selected && (
        <nav aria-label="Category path" className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <Link href="/store">Shop all</Link>
          {lineage(categories, selected).map(c => <Link key={c.id} href={collectionUrl(c.slug)} className="inline-flex items-center gap-2"><ChevronRight size={14}/>{c.name}</Link>)}
        </nav>
      )}
      <div className="shelf-title">
        <div>
          <h2 className="section-title mt-2 !text-2xl sm:!text-3xl">
            {appsMode
              ? "Apps & software"
              : catalogMode
                ? selected?.name ?? "Shop all"
                : "New arrivals"}
          </h2>
        </div>
        {!catalogMode && (
          <Link href="/store" className="more-link">
            View all <ChevronRight size={16} />
          </Link>
        )}
        {initialSearch && (
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-strong)] px-4 py-2 text-xs font-bold text-[var(--muted)]">
            Results for &ldquo;{initialSearch}&rdquo;
          </div>
        )}
      </div>

      <div
        className={
          catalogMode ? "mt-8 flex flex-col gap-8 lg:flex-row" : "mt-8"
        }
      >
        {catalogMode && (
          <FilterSidebar
            categories={categories}
            activeCategory={activeCategory}
            search={initialSearch}
            minPrice={0}
            maxPrice={maxPrice}
            price={price}
            onPrice={setPrice}
            appsMode={appsMode}
          />
        )}

        <div className="min-w-0 flex-1">
          {catalogMode && (
            <nav aria-label="Browse categories" className="mb-5 flex gap-2 overflow-x-auto pb-1 lg:hidden">
              <Link className="secondary-cta shrink-0" href={collectionUrl(undefined,initialSearch)}>All</Link>
              <Link className="secondary-cta shrink-0" href="/store?type=app">Software</Link>
              {(selected ? [selected, ...categories.filter(c=>c.id!==selected.id)] : categories).map(c => (
                <Link key={c.id} href={collectionUrl(c.slug, initialSearch)}
                  aria-current={activeCategory === c.id ? "page" : undefined}
                  className={`shrink-0 rounded-full border px-4 py-2 text-xs font-black ${activeCategory === c.id ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white" : "border-[var(--border)] bg-white text-slate-700"}`}>
                  {c.name}
                </Link>
              ))}
            </nav>
          )}
          {children.length > 0 && <nav className="mb-5 flex flex-wrap gap-2" aria-label="Subcategories">
            {children.map(c => <Link key={c.id} href={collectionUrl(c.slug, initialSearch)} className="rounded-xl bg-indigo-50 px-4 py-3 text-sm font-bold text-indigo-900">{c.name} →</Link>)}
          </nav>}

          {/* Mobile-first: always 2 columns on phones, growing on larger screens. Cards stay compact at every size (see .product-card-grid). */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
            {visibleProducts.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                index={index}
                saved={wishlistSet.has(product.id)}
                isLoggedIn={isLoggedIn}
              />
            ))}
          </div>

          {visibleProducts.length === 0 && (
            <div className="empty-state">
              <h3 className="text-xl font-bold text-[var(--foreground)]">
                Nothing on the shelf yet.
              </h3>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Try another search or browse all products.
              </p>
              <Link href="/store" className="gold-btn mt-6 min-h-12 px-6">
                Browse all products <ArrowRight size={15} />
              </Link>
            </div>
          )}

          {hasMore && <div className="mt-8 text-center">
            <button ref={sentinel} type="button" className="secondary-cta" disabled={busy} onClick={loadMore}>
              {busy ? "Loading…" : failed ? "Try again" : "Show more"}
            </button>
          </div>}
          {!hasMore && siblings.length > 0 && <nav aria-label="Related categories" className="mt-10 flex flex-wrap items-center gap-4">
            <strong>Explore more</strong>
            {siblings.map(c => <Link className="more-link" key={c.id} href={collectionUrl(c.slug)}>{c.name} →</Link>)}
          </nav>}
          {/* Real pagination — the catalog used to always fetch just the
              first 24 products with no way to reach anything beyond that. */}
          {pagination &&
            pagination.total > pagination.pageSize &&
            !continuous && (
              <div className="mt-8 flex items-center justify-center gap-3">
                {pagination.page > 1 ? (
                  <Link
                    href={pageHref(pagination, pagination.page - 1)}
                    className="secondary-cta"
                  >
                    Previous
                  </Link>
                ) : (
                  <span className="secondary-cta pointer-events-none opacity-40">
                    Previous
                  </span>
                )}
                <span className="text-xs font-bold text-[var(--muted)]">
                  Page {pagination.page} of{" "}
                  {Math.max(
                    1,
                    Math.ceil(pagination.total / pagination.pageSize),
                  )}
                </span>
                {pagination.page * pagination.pageSize < pagination.total ? (
                  <Link
                    href={pageHref(pagination, pagination.page + 1)}
                    className="secondary-cta"
                  >
                    Next
                  </Link>
                ) : (
                  <span className="secondary-cta pointer-events-none opacity-40">
                    Next
                  </span>
                )}
              </div>
            )}
        </div>
      </div>

      {!catalogMode && (
        <div className="mt-8 flex justify-center">
          <Link href="/store" className="secondary-cta">
            Explore the full store <ArrowRight size={15} />
          </Link>
        </div>
      )}
    </section>
  );

  return (
    <main className="store-shell">
      <StoreHeader initialSearch={initialSearch} categories={categories} />

      {!catalogMode && (
        <div className="store-container">
          <section
            className={"edit-hero" + (current ? " product-slide" : "")}
            aria-label="Store highlights"
            aria-roledescription="carousel"
          >
            <div className="edit-photo" key={current?.id ?? "intro"}>
              {current ? (
                <Image
                  unoptimized
                  src={primaryImage(current)!.url}
                  alt={current.title}
                  fill
                  className="object-contain"
                />
              ) : (
                <Image
                  priority
                  unoptimized
                  src="/study-edit.webp"
                  fill
                  alt="Silver headphones on a stack of blue books"
                />
              )}
            </div>
            <div className="edit-copy" aria-live="polite">
              <div className="edit-kicker">
                {current ? "In the spotlight" : "The study edit"}
              </div>
              {current ? (
                <>
                  <h1>{current.title}</h1>
                  <p>
                    {money(defaultVariant(current)?.price ?? current.basePrice)}
                  </p>
                </>
              ) : (
                <>
                  <h1>Study in style.</h1>
                  <p>
                    {hero?.title ||
                      "Books, study notes and everyday tech for your desk and beyond."}
                  </p>
                </>
              )}
              <Link href={current ? "/store/" + current.slug : "/store"}>
                {current ? "View product" : "Shop now"}
                <ArrowRight size={17} />
              </Link>
            </div>
            {!!picks.length && (
              <div className="edit-controls">
                <button aria-label="Previous highlight" onClick={() => go(-1)}>
                  <ChevronLeft size={18} />
                </button>
                {Array.from({ length: picks.length + 1 }, (_, i) => (
                  <button
                    key={i}
                    aria-label={"Show highlight " + (i + 1)}
                    aria-pressed={i === slide}
                    onClick={() => setSlide(i)}
                  >
                    <span />
                  </button>
                ))}
                <button aria-label="Next highlight" onClick={() => go(1)}>
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
          </section>
          <nav className="shop-shortcuts" aria-label="Shop by category">
            {shortcuts.map(({ name, Icon, href }, i) => (
              <Link key={href} href={href}>
                <span className={"tone-" + (i % 6)}>
                  <Icon size={23} strokeWidth={1.75} />
                </span>
                {name}
              </Link>
            ))}
          </nav>
        </div>
      )}
      {productGrid}
      {!catalogMode && (
        <Reveal className="store-container">
          <Link className="app-promo" href="/install">
            <Smartphone />
            <div>
              <strong>IlmAI Store on your phone</strong>
              <p>Open your basket and orders from your home screen.</p>
            </div>
            <ArrowRight />
          </Link>
        </Reveal>
      )}
      <StoreFooter categories={categories} />
    </main>
  );
}
