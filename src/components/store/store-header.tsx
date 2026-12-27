"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  Heart,
  Loader2,
  LogOut,
  Menu,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { CartBadge } from "@/components/store/cart-badge";
import { StudyBasketBar } from "@/components/store/study-basket-bar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { PHYSICAL_GOODS_ENABLED } from "@/constants/product";
import { siteConfig } from "@/config/site";
import type { Category } from "@/types/domain";

type Props = { initialSearch?: string; categories?: Category[] };

// These link by the real category slug (see FilterSidebar/CategoryManager —
// "digital"/"books"/"courses"/"bundles" are seeded category slugs), not a
// `search=` text match — a `search=` link only ever matched product title/description,
// never actual category membership.
const NAV_LINKS: Array<[string, string]> = [
  ["Study on IlmAI", siteConfig.ilmaiStudyUrl],
  ["Home", "/"],
  ["Shop", "/store"],
  ["International", "/international"],
  ["IlmAI Notes", "/store/ilm-ai-notes"],
  ["Request University Notes", "/store/university-note-request"],
  ...(PHYSICAL_GOODS_ENABLED
    ? [["Accessories", "/store?type=physical"] as [string, string]]
    : []),
  ["Software", "/store?type=app"],
  ["Digital Products", "/store?category=digital"],
  ...(PHYSICAL_GOODS_ENABLED
    ? [["Books", "/store?category=books"] as [string, string]]
    : []),
  ["Courses", "/store?category=courses"],
  ["Bundles", "/store?category=bundles"],
];

const FALLBACK_CATEGORY_LINKS: Array<[string, string]> = [
  ["Notes", "notes"],
  ...(PHYSICAL_GOODS_ENABLED ? [["Books", "books"] as [string, string]] : []),
  ["Courses", "courses"],
  ["Test Series", "test-series"],
  ["Bundles", "bundles"],
  ["Digital Products", "digital"],
];

export function StoreHeader({ initialSearch = "", categories = [] }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [query, setQuery] = useState(initialSearch);
  const [email, setEmail] = useState<string | null | undefined>(undefined); // undefined = still checking
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => setQuery(initialSearch), [initialSearch]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabase.auth
      .getUser()
      .then(({ data }) => setEmail(data.user?.email ?? null));
    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setEmail(session?.user?.email ?? null);
      },
    );
    return () => subscription.subscription.unsubscribe();
  }, []);

  async function signOut() {
    setSigningOut(true);
    await createSupabaseBrowserClient().auth.signOut();
    setSigningOut(false);
    router.push("/store");
    router.refresh();
  }

  useEffect(() => {
    if (!open) return;
    function close(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  return (
    <>
      <header className="boutique-header">
        <div className="store-container boutique-row">
          <Link
            href="/"
            className="boutique-logo"
            aria-label="IlmAI Store home"
          >
            <span>
              <ShoppingBag size={21} strokeWidth={2} />
            </span>
            IlmAI <b>Store</b>
          </Link>
          <nav className="wide-links" aria-label="Shop">
            <Link href="/store">Shop</Link>
            <Link href="/store/ilm-ai-notes">Study notes</Link>
            <Link href="/international">International</Link>
            <button
              aria-expanded={open}
              aria-controls="shop-menu"
              onClick={() => setOpen(!open)}
            >
              More <ChevronDown size={14} />
            </button>
          </nav>
          <form action="/store" role="search" className="boutique-search">
            <button aria-label="Search">
              <Search size={18} />
            </button>
            <input
              name="search"
              type="search"
              aria-label="Search the store"
              placeholder="Search products and notes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </form>
          <div className="boutique-actions">
            <Link
              className="wide-action"
              href="/account#wishlist"
              aria-label="Wishlist"
            >
              <Heart size={21} />
            </Link>
            <CartBadge />
            <Link
              className="wide-action"
              aria-label={email ? "My account" : "Sign in"}
              href={email === null ? "/login" : "/account"}
            >
              <UserRound size={21} />
            </Link>
            <button
              className="small-menu"
              aria-expanded={open}
              aria-controls="shop-menu"
              onClick={() => setOpen(!open)}
              aria-label={open ? "Close menu" : "Menu"}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        {open && (
          <>
            <button
              className="menu-shadow"
              aria-label="Dismiss menu"
              onClick={() => setOpen(false)}
            />
            <nav
              id="shop-menu"
              className="store-container boutique-menu"
              aria-label="All store links"
            >
              <div>
                <strong>Browse</strong>
                {NAV_LINKS.map(([label, href]) => (
                  <Link key={label} href={href} onClick={() => setOpen(false)}>
                    {label}
                  </Link>
                ))}
              </div>
              <div>
                <strong>Categories</strong>
                {(categories.length
                  ? categories.map((c) => [c.name, c.slug] as const)
                  : FALLBACK_CATEGORY_LINKS
                ).map(([name, slug]) => (
                  <Link
                    key={slug}
                    href={"/store?category=" + encodeURIComponent(slug)}
                    onClick={() => setOpen(false)}
                  >
                    {name}
                  </Link>
                ))}
              </div>
              <div>
                <strong>Your store</strong>
                <Link href="/account">Account</Link>
                <Link href="/orders">Track orders</Link>
                <Link href="/account#wishlist">Wishlist</Link>
                <Link href="/cart">Basket</Link>
                <Link href="/install">Install the app</Link>
                <a href={"mailto:" + siteConfig.supportEmail}>
                  Contact support
                </a>
                {email ? (
                  <button onClick={signOut} disabled={signingOut}>
                    {signingOut ? <Loader2 size={16} /> : <LogOut size={16} />}{" "}
                    Sign out
                  </button>
                ) : (
                  <Link href="/login">Sign in</Link>
                )}
              </div>
            </nav>
          </>
        )}
      </header>
      <StudyBasketBar />
    </>
  );
}
