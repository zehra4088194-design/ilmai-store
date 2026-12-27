import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { cjEnv, refreshCJ } from "@/services/CJOrders";

export const maxDuration = 120;
// Read status only. A scheduled job must never grant approval or book a shipment.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  const client = db(),
    until = Date.now() + 85000;
  let checked = 0,
    failed = 0;
  const prune = await client
    .from("cj_orders")
    .delete()
    .in("state", ["quoted", "initializing"])
    .is("tracker", null)
    .lt("created_at", new Date(Date.now() - 86400000).toISOString());
  if (prune.error) failed++;
  const lists = await Promise.all(
    ["payment_pending", "submitted"].map((state) =>
      client
        .from("cj_orders")
        .select("*")
        .eq("environment", cjEnv())
        .eq("state", state)
        .order("checked_at", { nullsFirst: true })
        .order("created_at")
        .limit(8),
    ),
  );
  if (lists.some((l) => l.error)) return new Response(null, { status: 500 });
  for (let i = 0; i < 8 && Date.now() < until; i++)
    for (const list of lists) {
      const row = list.data?.[i];
      if (!row || Date.now() >= until) continue;
      try {
        await refreshCJ(row);
        checked++;
      } catch {
        failed++;
        await client
          .from("cj_orders")
          .update({ checked_at: new Date().toISOString() })
          .eq("id", row.id)
          .eq("state", row.state);
      }
    }
  return Response.json({ checked, failed }, { status: failed ? 502 : 200 });
}
