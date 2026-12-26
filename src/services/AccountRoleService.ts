import "server-only";
import type { User } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { ValidationError } from "@/lib/errors";
import { ShopkeeperService } from "@/services/ShopkeeperService";

export type AccountRole = "buyer" | "seller";

export function safeStorePath(value: string | null | undefined, fallback = "/account"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}

function readRole(user: User): AccountRole | null {
  const role = user.app_metadata?.account_role;
  return role === "buyer" || role === "seller" ? role : null;
}

function readPayoutMobile(user: User): string {
  const mobile = user.app_metadata?.payout_mobile;
  return typeof mobile === "string" ? mobile : "";
}

async function writeAppMetadata(userId: string, patch: Record<string, unknown>) {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data.user) throw new ValidationError("Account could not be loaded.");
  const app_metadata = { ...(data.user.app_metadata ?? {}), ...patch };
  const { error: updateError } = await db.auth.admin.updateUserById(userId, { app_metadata });
  if (updateError) throw new Error(updateError.message);
  return data.user;
}

export const AccountRoleService = {
  readPayoutMobile,

  async resolve(user: User): Promise<AccountRole | null> {
    const existing = readRole(user);
    if (existing) return existing;

    const { data: seller, error } = await createSupabaseAdminClient()
      .from("sellers")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!seller) return null;

    await writeAppMetadata(user.id, { account_role: "seller" });
    return "seller";
  },

  async choose(user: User, role: AccountRole, businessName?: string): Promise<void> {
    const current = readRole(user);
    if (current && current !== role) {
      throw new ValidationError("This account already has a buyer or seller choice. Ask support if it needs to change.");
    }

    if (role !== "seller") {
      await writeAppMetadata(user.id, { account_role: role });
      return;
    }

    const db = createSupabaseAdminClient();
    const { data: seller, error: lookupError } = await db.from("sellers").select("id, business_name").eq("id", user.id).maybeSingle();
    if (lookupError) throw new Error(lookupError.message);

    const name = businessName?.trim() || null;
    if (!seller) {
      const { error: insertError } = await db.from("sellers").insert({
        id: user.id,
        email: user.email?.trim().toLowerCase() || null,
        business_name: name,
        status: "pending",
      });
      if (insertError && insertError.code !== "23505") throw new Error(insertError.message);
      await writeAppMetadata(user.id, { account_role: role });
      return;
    }

    await writeAppMetadata(user.id, { account_role: role });
    if (name && !seller.business_name) {
      const { error: updateError } = await db.from("sellers").update({ business_name: name }).eq("id", user.id);
      if (updateError) throw new Error(updateError.message);
    }
  },

  async savePayoutMobile(userId: string, mobile: string, prefix:string): Promise<void> {
    await writeAppMetadata(userId, { payout_mobile: mobile, jazzcash_prefix:prefix });
  },

  /**
   * Where a signed-in person should land.
   * No choice yet -> ask buyer vs seller.
   * Provisioned shopkeepers keep their portal on a generic landing, even
   * before they have picked a store role.
   * A new seller headed to the account home lands in the seller hub; a deep link is kept.
   */
  async destinationFor(user: User, requested: string | null | undefined): Promise<string> {
    const next = safeStorePath(requested);
    const generic = next === "/account" || next === "/" || next === "/store" || next === "/choose-account";
    const shopkeeper = await ShopkeeperService.getForUser(user.id);
    if (shopkeeper && generic) return "/shopkeeper";

    const role = await this.resolve(user);
    if (!role) {
      return `/choose-account?redirect=${encodeURIComponent(next)}`;
    }
    if (role === "seller" && generic) return "/seller";
    return next;
  },
};
