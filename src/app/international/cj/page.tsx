import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StoreHeader } from "@/components/store/store-header";
import { cjEnv, cjReady } from "@/services/CJOrders";
import { countryName, destinations, type CJOrder } from "@/lib/cj-order";
import Shop from "./Shop";
export const dynamic = "force-dynamic";
const countries = destinations
  .map((code) => ({ code, name: countryName(code) || "" }))
  .filter((c) => !!c.name)
  .sort((a, b) => a.name.localeCompare(b.name, "en"));
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ order?: string; item?: string }>;
}) {
  const {
    data: { user },
  } = await (await createSupabaseServerClient()).auth.getUser();
  const { order, item } = await searchParams;
  const client = db(),
    live = cjEnv() === "production";
  const admin =
    !live &&
    user &&
    !!(
      await client
        .from("admin_users")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle()
    ).data;
  const orders = user
    ? (
        await client
          .from("cj_orders")
          .select("id,state,quote,quantity,tracking,environment")
          .eq("buyer", user.id)
          .not("state", "in", "(quoted,initializing)")
          .order("created_at", { ascending: false })
          .limit(50)
      ).data
    : null;
  return (
    <>
      <StoreHeader />
      <Shop
        countries={countries}
        signed={!!user?.email_confirmed_at}
        checkout={cjReady() && (live || !!admin)}
        sandbox={!live}
        item={item}
        returned={order}
        orders={(orders ?? []).map(
          (
            o: Pick<
              CJOrder,
              "id" | "state" | "quote" | "quantity" | "tracking" | "environment"
            >,
          ) => ({
            id: o.id,
            title: o.quote.title,
            option: o.quote.option,
            total: o.quote.total,
            state: o.state,
            qty: o.quantity,
            tracking: o.tracking,
            env: o.environment,
          }),
        )}
      />
    </>
  );
}
