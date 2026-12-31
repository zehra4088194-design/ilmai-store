import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { artworkKey } from "@/services/GelatoDesign";
import { StorageService } from "@/services/StorageService";
import { refresh, environment } from "@/services/GelatoService";
export const maxDuration = 120;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret)
    return new Response(null, { status: 401 });
  const client = db();
  const cutoff = new Date(Date.now() - 86400000).toISOString();
  // Only initializing quotes may have an abandoned upload. Clean these
  // first so a storage outage cannot orphan customer photos without a retry.
  const stale = await client.from("gelato_orders").select("id,quote")
    .eq("state", "initializing").lt("created_at", cutoff).limit(40);
  if (stale.error) return new Response(null, { status: 500 });
  let failures = 0;
  for (const order of stale.data ?? []) {
    try {
      if (order.quote?.design) await StorageService.delete(artworkKey(order.id));
      const result = await client.from("gelato_orders").delete().eq("id", order.id).eq("state","initializing");
      if (result.error) failures++;
    } catch {
      failures++;
    }
  }
  const expired = await client
    .from("gelato_orders")
    .delete()
    .eq("state", "quoted")
    .lt("created_at", cutoff);
  if (expired.error) return new Response(null, { status: 500 });
  for (const state of ["payment_pending", "submitted"]) {
    let query = client
      .from("gelato_orders")
      .select("*")
      .eq("state", state)
      .eq("environment", environment());
    if (state === "payment_pending")
      query = query.gte(
        "created_at",
        new Date(Date.now() - 7 * 86400000).toISOString(),
      );
    const { data, error } = await query
      .order("checked_at", { nullsFirst: true })
      .limit(12);
    if (error) return new Response(null, { status: 500 });
    for (let i = 0; i < data.length; i += 4)
      await Promise.all(
        data.slice(i, i + 4).map(async (o) => {
          try {
            await refresh(o);
          } catch {
            failures++;
            await client
              .from("gelato_orders")
              .update({ checked_at: new Date().toISOString() })
              .eq("id", o.id)
              .eq("state", state);
          }
        }),
      );
  }
  return Response.json({ failures }, { status: failures ? 502 : 200 });
}
