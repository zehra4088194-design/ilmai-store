import "server-only";
import { createSupabaseAdminClient as client } from "@/lib/supabase/server-admin";
import { ValidationError } from "@/lib/errors";
import {
  gelatoAvailability,
  type Supplier,
  type Report,
  type Controls,
} from "@/lib/supplier-stock";
import { readGelatoStock } from "./GelatoService";
import {apnaStock,type ApnaInfo} from "@/lib/apna";
import {getApnaProduct} from "./ApnaApi";
import { readHhcStock } from "./HhcService";
import type { ImportInfo } from "@/lib/hhc";

const table = "supplier_stock_settings";
async function ensureApna(){
  const {error}=await client().rpc("ensure_apna_stock");
  if(error)throw new ValidationError("Apply the ApnaDropship stock migration first.");
}
export async function stockControls() {
  await ensureApna();
  const { data, error } = await client()
    .from(table)
    .select("provider,auto_sync,auto_hide,last_run,report")
    .order("provider");
  if (error || data.length !== 4)
    throw new ValidationError(
      "Supplier stock settings unavailable. Check the Store migration.",
    );
  return data as Controls[];
}

export async function saveControls(
  provider: Supplier,
  autoSync: boolean,
  autoHide: boolean,
) {
  const { error } = await client()
    .from(table)
    .update({
      auto_sync: provider === "markaz" ? false : autoSync,
      auto_hide: autoHide,
    })
    .eq("provider", provider)
    .select("provider")
    .single();
  if (error) throw new ValidationError("Unable to update stock settings.");
}

export async function applyStock(
  provider: Supplier,
  id: string,
  source: string,
  quantities: Record<string, number> | null,
  out: boolean | null,
  lease: string | null,
) {
  const { data, error } = await client().rpc("apply_supplier_stock", {
    p_provider: provider,
    p_id: id,
    p_source: source,
    p_quantities: quantities,
    p_out: out,
    p_lease: lease,
  });
  if (error || !data)
    throw new ValidationError(
      "Stock update failed. Check the Store migration and matching SKUs.",
    );
  return data as { updated: number; hidden: boolean };
}

type Online = Exclude<Supplier, "markaz">;
type Item = {
  id: string;
  uid?: string;
  title: string;
  metadata?: { hhc?: ImportInfo; apna?: ApnaInfo };
  product_variants?: { sku: string }[];
};
// Bounded, rotating batches. Attempts that do not resolve positively never write
// a quantity. The lease is re-checked by the RPC, even after a slow supplier reply.
export async function runStock(provider: Online, manual = false) {
  if(provider==="apna")await ensureApna();
  const db = client(),
    lease = crypto.randomUUID(),
    now = Date.now();
  const summary: Report = {
    checked: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    hidden: 0,
    more: false,
  };
  let claim = db
    .from(table)
    .update({ lease, locked_until: new Date(now + 150000).toISOString() })
    .eq("provider", provider)
    .lt("locked_until", new Date(now).toISOString());
  if (!manual) claim = claim.eq("auto_sync", true);
  const { data: lock, error } = await claim
    .select("resume_after")
    .maybeSingle();
  if (error)
    throw new ValidationError(
      "Stock sync unavailable. Check the Store migration.",
    );
  if (!lock)
    return {
      ...summary,
      message: manual
        ? "A sync is already running."
        : "Paused or already running.",
    };
  let cursor: string | null = lock.resume_after;
  try {
    if (
      !(
        provider === "apna" ? process.env.APNADROPSHIP_API_KEY : provider === "hhc"
          ? process.env.HHC_APP_KEY
          : process.env.GELATO_API_KEY
      )?.trim()
    )
      throw new ValidationError("Supplier key missing. Check server settings.");
    const batch = provider === "apna" ? 35 : provider === "hhc" ? 100 : 200;
    const load = async (after: string | null) => {
      let query =
        provider !== "gelato"
          ? db
              .from("products")
              .select("id,title,metadata,product_variants(sku)")
              .is("seller_id", null)
              .eq("metadata->>fulfillment_mode", provider)
              .eq("product_type", "physical")
              .in("status", manual ? ["draft", "published"] : ["published"])
          : db
              .from("gelato_products")
              .select("id,uid,title")
              .in("published", manual ? [true, false] : [true]);
      if (after) query = query.gt("id", after);
      const result = await query.order("id").limit(batch + 1);
      if (result.error)
        throw new ValidationError("Could not load supplier listings.");
      return result.data as Item[];
    };
    let items = await load(cursor);
    if (!items.length && cursor) items = await load(null);
    let regions: Map<string, boolean> | undefined;
    if (provider === "gelato" && items.length) {
      const uids = [...new Set(items.slice(0, batch).map((i) => i.uid!))];
      regions = gelatoAvailability(await readGelatoStock(uids));
    }
    const processItem = async (item: Item) => {
      summary.checked++;
      try {
        let result;
        if (provider === "apna") {
          const source=item.metadata?.apna;
          const quantities=source && apnaStock(source,(item.product_variants??[]).map(v=>v.sku),await getApnaProduct(source.id));
          if (!source||!quantities){summary.skipped++;return;}
          result=await applyStock(provider,item.id,String(source.id),quantities,null,lease);
        } else if (provider === "hhc") {
          const source = item.metadata?.hhc;
          const quantities =
            source &&
            (await readHhcStock(
              source,
              item.title,
              (item.product_variants ?? []).map((v) => v.sku),
            ));
          if (!source || !quantities) {
            summary.skipped++;
            return;
          }
          result = await applyStock(
            provider,
            item.id,
            String(source.id),
            quantities,
            null,
            lease,
          );
        } else {
          const out = regions?.get(item.uid!);
          if (out === undefined) {
            summary.skipped++;
            return;
          }
          result = await applyStock(
            provider,
            item.id,
            item.uid!,
            null,
            out,
            lease,
          );
        }
        summary.updated++;
        if (result.hidden) summary.hidden++;
      } catch {
        summary.failed++;
      }
    };
    const size = provider !== "gelato" ? 1 : 5;
    for (let i = 0; i < Math.min(batch, items.length); i += size) {
      if (
        Date.now() - now > 80000 ||
        (provider !== "gelato" && summary.failed >= 3)
      )
        break;
      const chunk = items.slice(i, Math.min(batch, i + size));
      await Promise.all(chunk.map(processItem));
      cursor = chunk.at(-1)!.id;
      if (provider !== "gelato" && i + 1 < items.length)
        await new Promise((resolve) => setTimeout(resolve, provider==="apna"?1100:300));
    }
    summary.more = summary.checked < items.length;
    if (!summary.more) cursor = null;
    if (summary.failed)
      summary.message =
        "Some listings failed. Previous inventory was kept for those listings.";
    else if (summary.skipped)
      summary.message =
        "Incomplete or non-stockable data. Those listings were left unchanged.";
  } catch (e) {
    summary.failed++;
    summary.message =
      e instanceof ValidationError
        ? e.publicMessage
        : "Supplier did not confirm availability. Previous stock kept.";
  } finally {
    const finish = await db
      .from(table)
      .update({
        last_run: new Date().toISOString(),
        report: summary,
        locked_until: new Date(0).toISOString(),
        lease: null,
        resume_after: cursor,
      })
      .eq("provider", provider)
      .eq("lease", lease)
      .select("provider")
      .single();
    if (finish.error)
      throw new ValidationError(
        "Check stock settings before retrying. Sync lease expired or report could not be saved.",
      );
  }
  return summary;
}
