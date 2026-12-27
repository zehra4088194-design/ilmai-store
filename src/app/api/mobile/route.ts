import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sameStorePost, validMobileCode } from "@/lib/auth/mobile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimiter, getClientAddress } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
const stateCookie = "__Host-ilmai-mobile-state";
const noCache = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
function json(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: noCache });
}

// A dedicated empty same-origin document lets native views call Store APIs
// with normal web cookies. There are no third-party scripts or session exports.
export function GET() {
  return new Response('<!doctype html><title>IlmAI mobile</title><meta name="ilmai-mobile" content="1">', {
    headers: {
      ...noCache,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: NextRequest) {
  const store = process.env.NEXT_PUBLIC_STORE_URL || "https://ilmai.store";
  if (!sameStorePost(request, store)) return json({ error: "Invalid request." }, 403);
  const body = await request.json().catch(() => null);
  const supabase = await createSupabaseServerClient();

  if (body?.action === "profile") {
    const { data, error } = await supabase.auth.getUser();
    if (error && error.name !== "AuthSessionMissingError" && error.status !== 401)
      return json({error: "Account unavailable. Please retry."}, 503);
    return json({ email: data.user?.email ?? null });
  }
  if (body?.action === "logout") {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    return error ? json({ error: "Sign out failed." }, 503) : json({ ok: true });
  }
  if (body?.action !== "start" && body?.action !== "finish") return json({ error: "Invalid action." }, 400);
  const rate = await rateLimiter.check("mobile-google:" + getClientAddress(request), 30, 60);
  if (!rate.allowed) return json({ error: "Please wait a minute before retrying." }, 429);

  if (body.action === "start") {
    const state = randomBytes(32).toString("hex");
    const callback = new URL("/auth/callback", store);
    callback.searchParams.set("next", "/mobile/google/" + state);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google", options: { redirectTo: callback.toString(), skipBrowserRedirect: true },
    });
    if (error || !data.url || !new URL(data.url).searchParams.has("code_challenge"))
      return json({ error: "Google login is unavailable." }, 503);
    const response = json({ url: data.url, state });
    response.cookies.set(stateCookie, state, {
      path: "/", httpOnly: true, secure: true, sameSite: "strict", maxAge: 600,
    });
    return response;
  }
  const state = request.cookies.get(stateCookie)?.value;
  if (!state || body.state !== state || !validMobileCode(body.code))
    return json({ error: "Start Google sign-in again." }, 400);
  const { data, error } = await supabase.auth.exchangeCodeForSession(body.code);
  const result = error || !data.user
    ? json({ error: "Sign-in expired. Please start again." }, 401)
    : json({ ok: true });
  result.cookies.set(stateCookie, "", { path: "/", httpOnly: true, secure: true, sameSite: "strict", maxAge: 0 });
  return result;
}
