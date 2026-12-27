"use client";

import { getTurnstileToken } from "@/lib/recaptcha-client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { GoogleSignInButton } from "@/components/account/GoogleSignInButton";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirect") || "/account";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: await getTurnstileToken("login") } });
      if (signInError) throw new Error(signInError.message);
      await fetch("/api/cart/merge", { method: "POST" }).catch(() => {});
      try {
        const destinationResponse = await fetch(
          `/api/auth/post-login-destination?redirect=${encodeURIComponent(redirectTo)}`,
          { cache: "no-store" },
        );
        const destinationJson = await destinationResponse.json().catch(() => null);
        const destination = typeof destinationJson?.destination === "string" ? destinationJson.destination : redirectTo;
        router.push(destination);
      } catch {
        router.push(redirectTo);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
      setLoading(false);
    }
  }

  return (
    <div className="mt-8 grid gap-4">
      <GoogleSignInButton redirectTo={redirectTo} />
      <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-[.16em] text-[#94A3B8]">
        <span className="h-px flex-1 bg-[#E2E8F0]" /> or email <span className="h-px flex-1 bg-[#E2E8F0]" />
      </div>
      <form onSubmit={onSubmit} className="grid gap-4">
        {error && <p className="rounded-xl bg-[#fbeaea] px-4 py-3 text-sm font-semibold text-[#a13f3f]">{error}</p>}
        <label className="grid gap-2 text-sm font-semibold text-[#0B1D3A]">
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="rounded-xl border bg-white px-4 py-3 text-sm font-normal text-[#0B1D3A] outline-none placeholder:text-[#64748B] focus:border-[#0F766E]"
          />
        </label>
        <label className="grid gap-2 text-sm font-semibold text-[#0B1D3A]">
          Password
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="rounded-xl border bg-white px-4 py-3 text-sm font-normal text-[#0B1D3A] outline-none placeholder:text-[#64748B] focus:border-[#0F766E]"
          />
        </label>
        <Link href="/forgot-password" className="-mt-1 text-right text-xs font-bold text-[#0F766E]">Forgot password?</Link>
        <button
          type="submit"
          disabled={loading}
          className="mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-[#0B1D3A] px-6 py-3.5 text-sm font-bold text-white transition hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <><Loader2 size={16} className="animate-spin" /> Signing in…</> : <>Sign in <ArrowRight size={16} /></>}
        </button>
        <p className="mt-2 text-center text-sm text-[#64748B]">
          New here?{" "}
          <Link href={`/signup${redirectTo !== "/account" ? `?redirect=${encodeURIComponent(redirectTo)}` : ""}`} className="font-bold text-[#0F766E]">
            Create an account
          </Link>
        </p>
      </form>
    </div>
  );
}
