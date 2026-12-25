import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AccountRoleService, safeStorePath } from "@/services/AccountRoleService";
import { requireUser } from "@/lib/auth/admin";
import { isAppError, parseOrThrow, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  role: z.enum(["buyer", "seller"]),
  businessName: z.string().trim().max(80).optional(),
  redirect: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { userId } = await requireUser();
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("A valid JSON request is required.");
    }
    const input = parseOrThrow(bodySchema, body);
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || user.id !== userId) throw new ValidationError("Account could not be loaded.");

    await AccountRoleService.choose(user, input.role, input.businessName);
    if (input.role === "seller") return NextResponse.json({destination:"/seller-request"});
    const refreshed = await supabase.auth.getUser();
    const live = refreshed.data.user ?? user;
    const current = {
      ...live,
      app_metadata: { ...live.app_metadata, account_role: input.role },
    };
    const destination = await AccountRoleService.destinationFor(current, safeStorePath(input.redirect));
    return NextResponse.json({ destination });
  } catch (error) {
    if (isAppError(error)) return NextResponse.json({ error: error.publicMessage }, { status: error.statusCode });
    logger.error("POST /api/account/role failed", { error: String(error) });
    return NextResponse.json({ error: "The account choice could not be saved." }, { status: 500 });
  }
}
