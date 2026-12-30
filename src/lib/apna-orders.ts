import type { Order } from "@/types/domain";
import { apnaSku, display, numeric, record, type ApnaLink } from "./apna";
import { shipments } from "./dispatch";
import { ValidationError } from "./errors";
import { pakistaniMobile } from "./cod";

export type ApnaParcel = {
  number: string;
  status?: string;
  carrier?: string;
  tracking?: string;
};
export type ApnaStatus = {
  state:
    "preparing" | "awaiting_admin" | "sending" | "check_supplier" | "booked";
  ref: string;
  parcels?: ApnaParcel[];
};
export type ApnaLinks = Record<string, ApnaLink>;
export function apnaItems(order: Order, links: ApnaLinks) {
  const group = shipments(order).find((g) => g.mode === "apna");
  if (
    !group ||
    order.paymentProvider !== "cod" ||
    order.total.currency !== "PKR" ||
    !Number.isSafeInteger(group.due) ||
    group.due <= 0 ||
    group.items.length !== Object.keys(links).length ||
    group.items.length !== order.apnaVariants?.length
  )
    throw new ValidationError(
      "ApnaDropship delivery or COD total could not be matched.",
    );
  const lines = group.items
    .slice()
    .sort((a, b) => a.variantId!.localeCompare(b.variantId!));
  const sum = lines.reduce((n, i) => n + i.lineTotal.amountMinor, 0);
  let cumulative = 0,
    allocated = 0;
  // Distribute only this parcel's share, including its portion of shipping and discount.
  return {
    due: group.due,
    items: lines.flatMap((i) => {
      const link = links[i.variantId!],
        qty = i.quantity;
      if (
        !link ||
        i.sku !== apnaSku(link) ||
        !Number.isSafeInteger(qty) ||
        qty < 1 ||
        !sum
      )
        throw new ValidationError("Review the original ApnaDropship SKUs.");
      cumulative += i.lineTotal.amountMinor;
      const target = Math.round((group.due * cumulative) / sum);
      const total = target - allocated;
      allocated = target;
      const price = Math.floor(total / qty),
        extra = total % qty;
      if (!Number.isSafeInteger(price) || price <= 0)
        throw new ValidationError(
          "ApnaDropship requires a positive price per unit.",
        );
      const item = (quantity: number, minor: number) => ({
        product_id: link.product_id,
        variant_id: link.variant_id ?? null,
        quantity,
        selling_price: minor / 100,
      });
      return [
        item(qty - extra, price),
        ...(extra ? [item(extra, price + 1)] : []),
      ];
    }),
  };
}
export function shippingForApna(order: Order) {
  const a = order.shippingAddress;
  if (
    a?.country !== "PK" ||
    !a.city?.trim() ||
    !a.line1?.trim() ||
    !a.fullName?.trim() ||
    !pakistaniMobile(a.phone)
  )
    throw new ValidationError("Check the delivery details for Pakistan.");
  return {
    customer_name: a.fullName,
    customer_phone: a.phone.replace(/[\s()-]/g, "").replace(/^\+?92/, "0"),
    city: a.city,
    address: [a.line1, a.line2, a.state, a.postalCode]
      .filter(Boolean)
      .join(", "),
  };
}
export function readQuote(raw: unknown, due: number) {
  const r = record(raw),
    d = record(r.data ?? raw),
    q = record(d.quote ?? d.summary ?? d.totals ?? d);
  const profit = numeric(
    q.estimated_profit ?? q.net_profit ?? q.profit ?? q.total_profit,
  );
  const minimum = numeric(
    q.minimum_selling_total ??
      q.min_selling_total ??
      q.minimum_selling_price ??
      q.break_even,
  );
  const quoted = numeric(
    q.selling_total ?? q.total_selling_price ?? q.cod_amount,
  );
  const delivery = numeric(
    q.delivery_charges ??
      q.delivery_charge ??
      q.total_delivery ??
      q.delivery ??
      q.shipping_cost,
  );
  const tax = numeric(q.total_tax ?? q.tax ?? q.taxes ?? q.government_tax);
  const parts = d.parcels ?? q.parcels;
  if (
    r.ok === false ||
    r.success === false ||
    q.valid === false ||
    q.can_order === false ||
    (profit === undefined && minimum === undefined) ||
    (quoted !== undefined && Math.round(quoted * 100) !== due)
  )
    throw new ValidationError(
      "Cannot verify ApnaDropship quote or break-even total. Check the supplier quote before booking.",
    );
  if (
    (profit !== undefined && profit < 0) ||
    (minimum !== undefined && Math.round(minimum * 100) > due)
  )
    throw new ValidationError(
      "Below ApnaDropship break-even. Do not book this order.",
    );
  return {
    due: due / 100,
    delivery,
    tax,
    minimum,
    profit,
    parcels: Array.isArray(parts) ? parts.length : undefined,
  };
}
export type ApnaQuote = ReturnType<typeof readQuote>;
export function readParcel(v: unknown): ApnaParcel {
  const p = record(v),
    number = display(p.order_number);
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(number))
    throw new ValidationError("Cannot verify ApnaDropship parcel number.");
  return {
    number,
    status: display(p.status).slice(0, 60),
    tracking: display(p.tracking_number).slice(0, 100),
    carrier: display(
      p.courier_name ?? record(p.courier).name ?? p.courier,
    ).slice(0, 100),
  };
}
export function readBooking(raw: unknown, ref: string) {
  const r = record(raw),
    d = record(r.data ?? raw);
  if (
    (r.ok !== true && r.success !== true && r.duplicate !== true) ||
    !Array.isArray(d.parcels) ||
    !d.parcels.length ||
    (d.external_order_id != null && d.external_order_id !== ref)
  )
    throw new ValidationError("Unconfirmed response. Check ApnaDropship.");
  return d.parcels.map(readParcel);
}
