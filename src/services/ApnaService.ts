import "server-only";
import { createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/server-admin";
import { ValidationError } from "@/lib/errors";
import { record } from "@/lib/apna";
import {
  apnaItems,
  shippingForApna,
  readQuote,
  readBooking,
  readParcel,
  type ApnaStatus,
} from "@/lib/apna-orders";
import type { AdminUser } from "@/types/domain";
import { AuditLogService } from "./AuditLogService";
import { OrderService } from "./OrderService";
import { apnaRequest, SupplierRejection } from "./ApnaApi";

const changed = () =>
  new ValidationError(
    "Order changed. Refresh and check the booking in Orders.",
  );
async function load(id: string) {
  const db = createSupabaseAdminClient();
  const { data: row, error } = await db
    .from("orders")
    .select("metadata,updated_at,status,payment_status")
    .eq("id", id)
    .single();
  const booking: ApnaStatus | undefined = row?.metadata?.apna;
  if (
    error ||
    !booking ||
    booking.ref !== "ILM-" + id ||
    row.metadata.payment_method !== "cod" ||
    row.status === "cancelled"
  )
    throw changed();
  return { db, row, booking };
}
export async function reviewApna(
  id: string,
  courier: number | undefined,
  admin: AdminUser,
  approvedQuote?: string,
) {
  const { db, row, booking } = await load(id);
  if (
    booking.state !== "awaiting_admin" ||
    row.status !== "pending" ||
    row.payment_status !== "pending"
  )
    throw changed();
  const order = await OrderService.getByIdAdmin(id);
  const { items, due } = apnaItems(order, row.metadata.apna_links);
  const shipping = shippingForApna(order);
  const request = { items, courier_id: courier };
  // Quotes never contain the customer's name, phone or address.
  const quote = readQuote(await apnaRequest("orders/quote", request), due);
  const revision = createHash("sha256")
    .update(JSON.stringify([id, row.updated_at, request, quote]))
    .digest("hex");
  if (approvedQuote === undefined) return { quote, revision };
  if (approvedQuote !== revision)
    throw new ValidationError(
      "Quote changed. Check the new quote before sending.",
    );
  const sending = { ...booking, state: "sending" };
  // Moving to processing and claiming the request together closes the race with cancellation.
  const claim = await db
    .from("orders")
    .update({
      status: "processing",
      metadata: { ...row.metadata, apna: sending },
    })
    .eq("id", id)
    .eq("status", "pending")
    .eq("updated_at", row.updated_at)
    .eq("payment_status", "pending")
    .eq("metadata->apna->>state", "awaiting_admin")
    .select("updated_at")
    .maybeSingle();
  if (claim.error || !claim.data) throw changed();
  let next: ApnaStatus;
  let failure: ValidationError | undefined;
  try {
    const reply = await apnaRequest("orders", {
      ...request,
      ...shipping,
      external_order_id: booking.ref,
    });
    next = {
      ...booking,
      state: "booked",
      parcels: readBooking(reply, booking.ref),
    };
  } catch (e) {
    // A timeout, a lost reply or invalid JSON could still mean a real booking.
    const rejected = e instanceof SupplierRejection;
    next = {
      ...booking,
      state: rejected ? "awaiting_admin" : "check_supplier",
    };
    failure = rejected
      ? e
      : new ValidationError(
          "Result uncertain. Check ApnaDropship against " +
            booking.ref +
            " before taking further action.",
        );
  }
  const result = await db
    .from("orders")
    .update({
      status: next.state === "awaiting_admin" ? "pending" : "processing",
      metadata: { ...row.metadata, apna: next },
    })
    .eq("id", id)
    .eq("updated_at", claim.data.updated_at)
    .eq("status", "processing")
    .eq("metadata->apna->>state", "sending")
    .select("id")
    .maybeSingle();
  await AuditLogService.record({
    actorId: admin.userId,
    actorRole: admin.role,
    entityType: "order",
    entityId: id,
    action: "apna.confirm",
    metadata: {
      reference: booking.ref,
      state: next.state,
      saved: !!result.data,
      parcels: next.parcels?.map((p) => p.number),
    },
  });
  if (result.error || !result.data) throw changed();
  if (failure) throw failure;
  return { ok: true };
}
export async function refreshApna(
  id: string,
  admin: AdminUser,
  reconcile?: string[],
) {
  const { db, row, booking } = await load(id);
  const numbers = reconcile ?? booking.parcels?.map((p) => p.number);
  if (
    !numbers?.length ||
    (reconcile
      ? !(
          booking.state === "check_supplier" ||
          (booking.state === "sending" &&
            Date.now() - Date.parse(row.updated_at) > 60000)
        )
      : booking.state !== "booked")
  )
    throw changed();
  const parcels = [];
  for (const number of new Set(numbers)) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(number)) throw changed();
    const r = record(await apnaRequest("orders/" + encodeURIComponent(number)));
    const data = record(r.data ?? r);
    const detail = record(data.order ?? data);
    const parcel = readParcel(detail);
    if (
      parcel.number !== number ||
      ((reconcile || detail.external_order_id != null) &&
        detail.external_order_id !== booking.ref)
    )
      throw new ValidationError(
        "Could not verify the parcel against the original order reference.",
      );
    parcels.push(parcel);
  }
  const updated = await db
    .from("orders")
    .update({
      metadata: {
        ...row.metadata,
        apna: { ...booking, state: "booked", parcels },
      },
    })
    .eq("id", id)
    .eq("updated_at", row.updated_at)
    .eq("metadata->apna->>state", booking.state)
    .select("id")
    .maybeSingle();
  if (updated.error || !updated.data) throw changed();
  if (reconcile)
    await AuditLogService.record({
      actorId: admin.userId,
      actorRole: admin.role,
      entityType: "order",
      entityId: id,
      action: "apna.reconcile",
      metadata: { numbers },
    });
  return { ok: true };
}
