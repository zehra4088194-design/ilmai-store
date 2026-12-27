import { mobileCallback } from "@/lib/auth/mobile";
import { NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeRedirect } from "@/lib/auth/safe-redirect";
import { logger } from "@/lib/logger";
import { AccountRoleService, safeStorePath } from "@/services/AccountRoleService";

/**
 * GET /auth/callback — lands here for any Supabase email link that uses the
 * PKCE code flow (the browser client is created with `createBrowserClient`,
 * which defaults to PKCE), Google sign-in, and the password-recovery link.
 * Exchanges the `code` query param for a real session (this has to happen
 * server-side so the session cookies get set), then forwards on.
 *
 * No `next` means the password-reset email, which still lands on
 * /auth/reset-password. Signup and Google pass next=/choose-account so a
 * brand-new person is asked buyer vs seller; someone who already chose is
 * sent to their hub instead.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = request.nextUrl.searchParams.get("next");
  const mobile = mobileCallback(next, code);
  if (mobile) {
    return new Response(null, { status: 302, headers: {
      Location: mobile, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
    } });
  }
  const destination = safeStorePath(next,"/auth/reset-password");

  if (!code) return safeRedirect(destination);

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;

    if (destination.startsWith("/auth/reset-password")) return safeRedirect(destination);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return safeRedirect(destination);

    const requested = destination.startsWith("/choose-account")
      ? safeStorePath(new URL(destination, "https://relative.invalid").searchParams.get("redirect"))
      : destination;
    return safeRedirect(await AccountRoleService.destinationFor(user, requested));
  } catch (error) {
    logger.error("GET /auth/callback failed", { error: error instanceof Error ? error.message : String(error) });
    return safeRedirect("/login?error=link-expired");
  }
}
