"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function GoogleSignInButton({ redirectTo }: { redirectTo: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setError(null);
    const native = (window as Window & { ReactNativeWebView?: { postMessage(message: string): void } }).ReactNativeWebView;
    if (native && navigator.userAgent.includes("IlmAIStoreNative/1")) {
      native.postMessage("ilmai-google");
      return;
    }
    setLoading(true);
    try {
      // Supabase otherwise redirects disabled providers to a raw JSON error.
      const settings = await fetch(new URL("/auth/v1/settings", process.env.NEXT_PUBLIC_SUPABASE_URL!), {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
        cache: "no-store", signal: AbortSignal.timeout(5000)
      }).then(r=>r.ok ? r.json() : null).catch(()=>null);
      if (settings?.external?.google === false) {
        throw new Error("Google sign-in is unavailable. Please use email to continue.");
      }
      const next = `/choose-account?redirect=${encodeURIComponent(redirectTo || "/account")}`;
      const callback = new URL("/auth/callback", window.location.origin);
      callback.searchParams.set("next", next);
      const { error: oauthError } = await createSupabaseBrowserClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback.toString() },
      });
      if (oauthError) throw new Error(oauthError.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in could not start.");
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-3">
      <button
        type="button"
        onClick={signIn}
        disabled={loading}
        className="inline-flex items-center justify-center gap-3 rounded-full border bg-white px-6 py-3.5 text-sm font-bold text-[#0B1D3A] transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? <Loader2 size={16} className="animate-spin" /> : (
          <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden>
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
          </svg>
        )}
        Continue with Google
      </button>
      {error && <p className="rounded-xl bg-[#fbeaea] px-4 py-3 text-sm font-semibold text-[#a13f3f]">{error}</p>}
    </div>
  );
}
