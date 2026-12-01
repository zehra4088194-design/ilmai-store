"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShoppingBag, Store } from "lucide-react";

export function ChooseAccountForm({ redirectTo, email }: { redirectTo: string; email: string }) {
  const router = useRouter();
  const [role, setRole] = useState<"buyer" | "seller" | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(nextRole: "buyer" | "seller") {
    setError(null);
    setLoading(true);
    setRole(nextRole);
    try {
      const response = await fetch("/api/account/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: nextRole,
          businessName: nextRole === "seller" ? businessName : undefined,
          redirect: redirectTo,
        }),
      });
      const result = await response.json() as { destination?: string; error?: string };
      if (!response.ok || !result.destination) throw new Error(result.error || "Could not save your choice.");
      router.push(result.destination);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your choice.");
      setLoading(false);
    }
  }

  return (
    <div className="mt-8 grid gap-4">
      {error && <p className="rounded-xl bg-[#fbeaea] px-4 py-3 text-sm font-semibold text-[#a13f3f]">{error}</p>}
      <button
        type="button"
        disabled={loading}
        onClick={() => void choose("buyer")}
        className="rounded-3xl border bg-white p-5 text-left shadow-sm transition hover:border-[#0F766E] disabled:opacity-60"
      >
        <span className="flex items-center gap-3 text-lg font-black"><ShoppingBag className="text-[#0F766E]" size={22} /> Buyer account</span>
        <span className="mt-2 block text-sm leading-6 text-[#64748B]">Orders, downloads, wishlist. You are here to buy from the store.</span>
        {loading && role === "buyer" && <span className="mt-3 flex items-center gap-2 text-xs font-bold text-[#0F766E]"><Loader2 size={14} className="animate-spin" /> Saving…</span>}
      </button>

      <div className="rounded-3xl border bg-white p-5 shadow-sm">
        <p className="flex items-center gap-3 text-lg font-black"><Store className="text-[#0F766E]" size={22} /> Seller account</p>
        <p className="mt-2 text-sm leading-6 text-[#64748B]">Your products stay here, plus a counter QR. Put your JazzCash number in, type the price, and the payment QR updates immediately.</p>
        <label className="mt-4 grid gap-2 text-sm font-semibold">
          Shop name <span className="font-normal text-[#64748B]">(optional)</span>
          <input
            value={businessName}
            onChange={(event) => setBusinessName(event.target.value)}
            maxLength={80}
            placeholder="e.g. Noor Books"
            className="rounded-xl border bg-[#F8FAFC] px-4 py-3 text-sm font-normal outline-none focus:border-[#0F766E]"
          />
        </label>
        <button
          type="button"
          disabled={loading}
          onClick={() => void choose("seller")}
          className="mt-4 inline-flex items-center justify-center gap-2 rounded-full bg-[#0B1D3A] px-6 py-3.5 text-sm font-bold text-white transition hover:bg-[#115E59] disabled:opacity-60"
        >
          {loading && role === "seller" ? <><Loader2 size={16} className="animate-spin" /> Opening seller hub…</> : "Continue as seller"}
        </button>
      </div>
      <p className="text-center text-xs text-[#64748B]">Signed in as {email}. This choice is saved on the account.</p>
    </div>
  );
}
