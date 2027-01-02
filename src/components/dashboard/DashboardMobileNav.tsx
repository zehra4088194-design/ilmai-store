"use client";

import { useState } from "react";
import { DashboardMark } from "@/components/store/brand";
import Link from "next/link";
import { Menu, X } from "lucide-react";

type NavItem = readonly [string, string];

/**
 * Shared header hamburger + slide-in drawer for the admin/seller
 * dashboards. Both layouts previously rendered their sidebar nav as
 * `hidden lg:block` with nothing standing in for it below that breakpoint
 * — every nav destination other than whatever page you were already on was
 * simply unreachable on a phone. This is the mobile fallback.
 */
export function DashboardMobileNav({ brandLabel, navigation }: { brandLabel: string; navigation: readonly NavItem[] }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] text-[#0B1D3A] lg:hidden"
      >
        <Menu size={20} />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-0 flex h-dvh w-72 max-w-[85vw] flex-col overflow-hidden bg-[#0B1D3A] p-6 text-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between">
              <Link href="/" className="flex items-center gap-3 text-lg font-bold" onClick={() => setOpen(false)}>
                <DashboardMark /> {brandLabel}
              </Link>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-lg p-2 hover:bg-white/10">
                <X size={20} />
              </button>
            </div>
            <nav aria-label={`${brandLabel} navigation`} tabIndex={0} className="mt-6 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden overscroll-contain pb-4 pr-2 text-sm [scrollbar-gutter:stable] [scrollbar-width:thin]">
              {navigation.map(([label, href]) => (
                <Link key={href} href={href} onClick={() => setOpen(false)} className="shrink-0 rounded-xl px-4 py-3 hover:bg-white/10">
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
