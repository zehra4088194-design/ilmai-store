import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StoreHeader } from "@/components/store/store-header";
import { getPrintSettings } from "@/services/GelatoDesign";
import { StorageService } from "@/services/StorageService";
import { environment, ready } from "@/services/GelatoService";
import Shop from "./Shop";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const {
    data: { user },
  } = await (await createSupabaseServerClient()).auth.getUser();
  const client = db(),
    live = environment() === "production";
  const admin =
    !live && user
      ? !!(
          await client
            .from("admin_users")
            .select("user_id")
            .eq("user_id", user.id)
            .maybeSingle()
        ).data
      : false;
  const { data } = await client
    .from("gelato_products")
    .select("*")
    .eq("published", true)
    .order("created_at", { ascending: false });
  const settings = await getPrintSettings((data ?? []).map(p => p.id), true)
    .catch(() => null);
  const products = await Promise.all(
    (data ?? []).filter(p=>!p.stock_hidden).map(async (p) => ({
      id:p.id, title:p.title, soldOut:!!p.stock_out,
      design: settings?.get(p.id),
      preview: await StorageService.getProductMediaUrl(p.preview),
    })),
  );
  const orders = user
    ? (
        await client
          .from("gelato_orders")
          .select("id,state,tracking,quote,gelato_products(title),environment")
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
        products={products}
        signed={!!user?.email_confirmed_at}
        available={ready() && (live || admin)}
        sandbox={!live}
        returned={(await searchParams).order}
        orders={(orders ?? []).map((o) => ({
          id: o.id,
          state: o.state,
          tracking: o.tracking,
          total: o.quote.total,
          customization: o.quote.customization,
          title: (o.gelato_products as unknown as { title: string }).title,
          env: o.environment,
        }))}
      />
    </>
  );
}
