/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only";
import {planFields,type SellerPlan} from "@/lib/seller-plan";
import { allowedPrevious, type SellerStatus } from "@/lib/seller-review";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";

export interface SellerAccount {
  id: string;
  email: string | null;
  businessName: string | null;
  status: SellerStatus;
  createdAt: string;
  qrLimit:number|null;
  qrUsed:number;
  qrTotal:number;
  qrCycle:string;
  qrExpires:string|null;
  sellerExpires:string|null;
  productCount: number;
  commissionRateBps: number;
}

function mapSeller(row: any): SellerAccount {
  return {
    id: row.id,
    email: row.email ?? null,
    businessName: row.business_name ?? null,
    status: row.status,
    qrLimit:row.qr_limit,qrUsed:row.qr_used,qrTotal:row.qr_total,qrCycle:row.qr_cycle,
    qrExpires:row.qr_expires_at,sellerExpires:row.seller_expires_at,
    createdAt: row.created_at,
    productCount: Array.isArray(row.products) ? row.products.length : (row.product_count ?? 0),
    commissionRateBps: row.commission_rate_bps ?? 2000,
  };
}

export const SellerService = {
  /**
   * The whole "add a seller" flow: admin types an email, we resolve it to
   * an existing auth user (get_user_id_by_email — see migration 015) and
   * create the sellers row. Deliberately does NOT create a new auth account
   * — the person has to have already signed up on the store themselves
   * (same pattern this repo already uses for granting admin access), so an
   * admin can never plant a password-less account they'd have to hand
   * credentials for.
   */
  async adminAddSellerByEmail(email: string, businessName?: string, plan?:SellerPlan): Promise<SellerAccount> {
    const db = createSupabaseAdminClient();
    const { data: userId, error: lookupError } = await db.rpc("get_user_id_by_email", { p_email: email.trim().toLowerCase() });
    if (lookupError) throw new Error(lookupError.message);
    if (!userId) throw new NotFoundError("No account found for that email — they need to sign up on the store first.");

    const { data: existing } = await db.from("sellers").select("id").eq("id", userId).maybeSingle();
    if (existing) throw new ConflictError("This person is already a seller.");

    const { data, error } = await db
      .from("sellers")
      .insert({ id: userId, email: email.trim().toLowerCase(), business_name: businessName?.trim() || null, status: "pending" })
      .select("*, products(id)")
      .single();
    if (error || !data) throw new ValidationError(error?.message ?? "Seller could not be added.");
    return this.adminSetSellerStatus(userId, "active", "pending",plan);
  },

  async adminListSellers(): Promise<SellerAccount[]> {
    const { data, error } = await createSupabaseAdminClient()
      .from("sellers")
      .select("*, products(id)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapSeller);
  },

  async adminSetSellerStatus(sellerId: string, status: "active" | "suspended" | "rejected", expected?: SellerAccount["status"], plan?:SellerPlan): Promise<SellerAccount> {
    const previous=allowedPrevious(status,expected);
    if (!previous.length) throw new ConflictError("Invalid seller status change.");
    const { data, error } = await createSupabaseAdminClient()
      .from("sellers")
      .update({ status, ...(status==="active" && plan ? planFields(plan) : {}) })
      .eq("id", sellerId)
      .in("status", previous)
      .select("*, products(id)")
      .maybeSingle();
    if (error) throw new ValidationError(error.message);
    if (!data) throw new NotFoundError("Seller not found.");
    return mapSeller(data);
  },

  async renew(id:string,cycle:string,plan:SellerPlan){
    const {data,error}=await createSupabaseAdminClient().from("sellers").update(planFields(plan))
      .eq("id",id).eq("qr_cycle",cycle).eq("status","active").select("*, products(id)").maybeSingle();
    if(error || !data) throw new ConflictError("Refresh to check the current plan before renewing.");
    return mapSeller(data);
  },

  async history(id:string){
    const {data,error}=await createSupabaseAdminClient().from("seller_qr_events")
      .select("created_at,provider,kind,amount,last_four").eq("seller_id",id).order("created_at",{ascending:false}).limit(25);
    if(error) throw error;
    return data;
  },

  async adminRemoveSeller(sellerId: string): Promise<void> {
    const open=await createSupabaseAdminClient().from("orders").select("id")
      .contains("metadata",{seller_ids:[sellerId]}).in("status",["pending","processing"]).limit(1);
    if (open.error || open.data.length) throw new ConflictError("Resolve outstanding deliveries before removing this seller.");
    // Their products fall back to platform-owned (seller_id -> null via the
    // FK's ON DELETE SET NULL) rather than disappearing — see migration 015.
    const { error } = await createSupabaseAdminClient().from("sellers").delete().eq("id", sellerId);
    if (error) throw new Error(error.message);
  },

  async getOwnProfile(sellerId: string): Promise<SellerAccount> {
    const { data, error } = await createSupabaseAdminClient()
      .from("sellers")
      .select("*, products(id)")
      .eq("id", sellerId)
      .single();
    if (error || !data) throw new NotFoundError("Seller not found.");
    return mapSeller(data);
  },
};
