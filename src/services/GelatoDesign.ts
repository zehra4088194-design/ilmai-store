import "server-only";
import { createSupabaseAdminClient as db } from "@/lib/supabase/server-admin";
import { dollarsToCents, printSetting, printSpec, type PrintSetting } from "@/lib/gelato-design";
import { normalizeBlank } from "@/lib/gelato-image";
import { PrintError } from "@/lib/gelato";
import { StorageService } from "./StorageService";

const settingKey = (id: string) => "gelato.design." + id;
export async function getPrintSettings(ids: string[], publicUrls = false) {
  const settings = new Map<string, PrintSetting>();
  // Limit the URL length for PostgREST. This table is service-role only.
  for (let i = 0; i < ids.length; i += 75) {
    const chunk = ids.slice(i, i + 75);
    const { data, error } = await db().from("platform_settings")
      .select("key,value").in("key", chunk.map(settingKey));
    if (error) throw new PrintError("Print settings are unavailable. Refresh and try again.");
    for (const row of data ?? []) {
      const parsed = printSetting.safeParse(row.value);
      if (!parsed.success) continue;
      const setting = parsed.data;
      if (publicUrls && setting.mockup)
        setting.mockup.image = await StorageService.getProductMediaUrl(setting.mockup.image);
      settings.set(row.key.slice(settingKey("").length), setting);
    }
  }
  return settings;
}

export async function requirePrintSpec(id: string, version: unknown) {
  const spec = (await getPrintSettings([id])).get(id)?.spec;
  if (!spec || spec.version !== version)
    throw new PrintError("Customization changed. Refresh the product and request a new quote.");
  return spec;
}

export async function savePrintSetting(id: string, form: FormData, admin: string) {
  const client = db();
  const { data, error } = await client.from("gelato_products").select("id").eq("id",id).single();
  if (error || !data) throw new PrintError("Gelato product not found.");
  if (!form.has("enabled")) {
    const result = await client.from("platform_settings").delete().eq("key",settingKey(id));
    if (result.error) throw new PrintError("Could not turn off customization.");
    return;
  }
  const spec = printSpec.safeParse({
    version: crypto.randomUUID(), feeCents: dollarsToCents(form.get("fee")),
    width: Number(form.get("width")), height: Number(form.get("height")),
  });
  if (!spec.success)
    throw new PrintError("Check the USD fee and print size. Use 300–6500 pixels per side, up to 24 megapixels.");
  const file = form.get("blank");
  const previous = (await getPrintSettings([id])).get(id)?.mockup;
  let image = form.has("removeBlank") ? undefined : previous?.image;
  if (file instanceof File && file.size) {
    const bytes = await normalizeBlank(file);
    image = (await StorageService.uploadProductMedia("gelato/blank/" + crypto.randomUUID() + ".jpg", bytes, "image/jpeg")).key;
  }
  const value = printSetting.parse({
    spec: spec.data,
    mockup: image ? { image, size: Number(form.get("size")), x: Number(form.get("x")), y: Number(form.get("y")) } : undefined,
  });
  const result = await client.from("platform_settings").upsert({
    key: settingKey(id), value, updated_by: admin, updated_at: new Date().toISOString(),
  }, {onConflict:"key"});
  if (result.error) throw new PrintError("Could not save print settings.");
}

// Derive the key from the server's order UUID, never from a customer's input.
export function artworkKey(orderId: string) {
  return (process.env.B2_PRIVATE_DOWNLOADS_PREFIX ?? "private/") + "gelato-orders/" + orderId + ".png";
}
