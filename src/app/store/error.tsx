"use client";

import Link from "next/link";

export default function StoreError({ reset }: { reset: () => void }) {
  return (
    <main className="store-shell flex min-h-[70vh] items-center justify-center px-5">
      <section role="alert" className="max-w-md rounded-3xl border bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">We couldn’t load this page</h1>
        <p className="mt-3 text-slate-600">Try again or browse the full store.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" className="gold-btn px-5" onClick={reset}>Try again</button>
          <Link className="secondary-cta" href="/store">All products</Link>
        </div>
      </section>
    </main>
  );
}
