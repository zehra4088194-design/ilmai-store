import { StoreBrand } from "@/components/store/brand";
import {logger} from "@/lib/logger";
import { SellerService } from "@/services/SellerService";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Package, QrCode } from "lucide-react";
import { requireUser } from "@/lib/auth/admin";
import { AuthenticationError } from "@/lib/errors";
import { OrderService } from "@/services/OrderService";
import { WishlistService } from "@/services/WishlistService";
import { CustomerService } from "@/services/CustomerService";
import { ReferralService } from "@/services/ReferralService";
import { AccountRoleService } from "@/services/AccountRoleService";
import { ShopkeeperService } from "@/services/ShopkeeperService";
import { WishlistSection } from "@/components/account/WishlistSection";
import { AddressBook } from "@/components/account/AddressBook";
import { ReferralCard } from "@/components/account/ReferralCard";
import { AccountPrivacyActions } from "@/components/account/AccountPrivacyActions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Order } from "@/types/domain";
import { formatMoney } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const money = formatMoney;

const STATUS_LABEL: Record<Order["status"], string> = {
  pending: "Pending",
  processing: "Processing",
  fulfilled: "Fulfilled",
  completed: "Completed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

export default async function AccountPage() {
  let userId: string;
  let email: string | null;
  try {
    ({ userId, email } = await requireUser());
  } catch (err) {
    if (err instanceof AuthenticationError) redirect("/login?redirect=/account");
    throw err;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const role = user ? await AccountRoleService.resolve(user) : null;
  const sellerStatus = role === "seller" ? (await SellerService.getOwnProfile(userId).catch(()=>null))?.status : null;
  const shopkeeper = user ? await ShopkeeperService.getForUser(user.id) : null;
  if (!role && !shopkeeper) redirect("/choose-account?redirect=%2Faccount");

  const [orders, wishlistProducts, addresses, referral] = await Promise.all([
    OrderService.listForUser(userId),
    WishlistService.list(userId),
    CustomerService.listAddresses(userId),
    Promise.all([
      ReferralService.getOrCreateCode(userId),
      ReferralService.countConversions(userId),
    ]).catch(() => {
      logger.warn("account.referral_unavailable");
      return null;
    }),
  ]);

  return (
    <main className="min-h-screen bg-[#F1F5F9] px-5 py-14 text-[#0B1D3A]">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StoreBrand />
          <Link href="/store" className="text-sm font-semibold text-[#5832da]">Back to store</Link>
        </div>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#0F766E]">My account</p>
            <h1 className="display-font mt-2 text-4xl leading-tight sm:text-5xl">Your orders.</h1>
            {email && <p className="mt-2 text-sm text-[#64748B]">Signed in as {email}</p>}
          </div>
          {role === "seller" && sellerStatus !== "active" && <Link href="/seller-request">Seller request · {sellerStatus ?? "Check status"}</Link>}
          {sellerStatus === "active" && (
            <div className="flex flex-wrap gap-2">
              <Link href="/seller" className="rounded-full border bg-white px-4 py-2 text-sm font-bold">Seller hub</Link>
              <Link href="/seller/receive" className="inline-flex items-center gap-2 rounded-full bg-[#0B1D3A] px-4 py-2 text-sm font-bold text-white"><QrCode size={14} /> Receive payment</Link>
            </div>
          )}
        </div>

        {orders.length === 0 ? (
          <div className="mt-10 rounded-[2rem] border bg-white p-10 text-center">
            <p className="display-font text-3xl">No orders yet.</p>
            <p className="mt-3 text-sm leading-6 text-[#64748B]">Everything you buy will show up here.</p>
            <Link href="/store" className="mt-6 inline-flex rounded-full bg-[#0B1D3A] px-5 py-3 text-sm font-bold text-white">
              Browse the store
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid gap-4">
            {orders.map((order) => (
              <Link
                key={order.id}
                href={`/orders/${order.id}`}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[1.75rem] border bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-xl"
              >
                <div className="flex items-center gap-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#0F766E]/25 text-[#0B1D3A]">
                    <Package size={20} strokeWidth={1.5} />
                  </span>
                  <div>
                    <p className="font-bold text-[#0B1D3A]">{order.orderNumber}</p>
                    <p className="mt-1 text-sm text-[#64748B]">
                      {new Date(order.createdAt).toLocaleDateString("en-PK", { year: "numeric", month: "short", day: "numeric" })}
                      {" · "}
                      {order.items.length} item{order.items.length === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-6">
                  <span className="rounded-full bg-[#F1F5F9] px-3 py-1 text-xs font-bold uppercase tracking-widest text-[#0F766E]">
                    {STATUS_LABEL[order.status] ?? order.status}
                  </span>
                  <span className="font-bold text-[#0F766E]">{money(order.total)}</span>
                  <ChevronRight size={18} className="text-[#64748B]" />
                </div>
              </Link>
            ))}
          </div>
        )}

        <div className="mt-10 grid gap-6">
          <div id="wishlist"><WishlistSection initialProducts={wishlistProducts} /></div>
          <AddressBook initialAddresses={addresses} />
          {referral ? <ReferralCard code={referral[0]} conversionCount={referral[1]} /> : (
            <p className="rounded-2xl bg-white p-6">Your referral link is temporarily unavailable. Try again later.</p>
          )}
          <AccountPrivacyActions />
        </div>
      </div>
    </main>
  );
}
