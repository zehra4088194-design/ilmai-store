import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AccountRoleService, safeStorePath } from "@/services/AccountRoleService";

/**
 * Resolve the Store landing page after a successful sign-in.
 * Someone who has not picked buyer or seller is sent to that question.
 * Shopkeeper access stays an admin-provisioned portal. Sellers with no
 * deeper destination land in the seller hub, which still has products
 * plus the counter QR.
 */
export async function GET(request: NextRequest) {
  const destination = safeStorePath(request.nextUrl.searchParams.get("redirect"));
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ destination }, { status: 401 });
  }

  const resolved = await AccountRoleService.destinationFor(user, destination);
  return NextResponse.json({ destination: resolved });
}
