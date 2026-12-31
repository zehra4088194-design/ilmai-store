import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { environment, ready } from "@/services/GelatoService";
import { getPrintSettings } from "@/services/GelatoDesign";
import { StorageService } from "@/services/StorageService";
import Panel from "./Panel";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; tab?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams,
    page = Math.max(0, Math.min(10000, Math.floor(Number(params.page) || 0)));
  const tab =
    params.tab === "history"
      ? "history"
      : params.tab === "payment"
        ? "payment"
        : "pending";
  const [products, orders] = await Promise.all([
    db()
      .from("gelato_products")
      .select("id,title,uid,published,markup_cents,preview")
      .order("created_at", { ascending: false }),
    db()
      .from("gelato_orders")
      .select("*,gelato_products(title,uid)")
      .in(
        "state",
        tab === "history"
          ? ["declined", "submitted", "closed"]
          : tab === "payment"
            ? ["payment_pending"]
            : ["paid", "sending", "review"],
      )
      .order("created_at", { ascending: false })
      .range(page * 25, page * 25 + 25),
  ]);
  const settings = await getPrintSettings((products.data ?? []).map(p => p.id), true)
    .catch(() => null);
  const items = await Promise.all(
    (products.data ?? []).map(async (p) => ({
      ...p,
      design: settings?.get(p.id),
      preview: await StorageService.getProductMediaUrl(p.preview),
    })),
  );
  return (
    <Panel
      products={items}
      orders={orders.data ?? []}
      tab={tab}
      page={page}
      env={environment()}
      settingsFailed={!settings}
      catalogKey={Boolean(process.env.GELATO_API_KEY?.trim())}
      configured={ready()}
      missing={!!products.error || !!orders.error}
    />
  );
}
