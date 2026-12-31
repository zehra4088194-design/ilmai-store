import type { PrintSpec } from "./gelato-design";
import { z } from "zod";
export class PrintError extends Error {}
export const uid = z.string().regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.+-]{0,499}$/);
const field = z.string().trim().min(1).max(100);
export const recipient = z
  .object({
    firstName: field,
    lastName: field,
    addressLine1: field,
    city: field,
    state: z.string().trim().max(80),
    country: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/),
    postCode: field,
    phone: z
      .string()
      .trim()
      .regex(/^\+[1-9]\d{6,14}$/),
  })
  .refine((a) => !["US", "CA", "AU"].includes(a.country) || a.state.length > 0);
export type Product = {
  id: string;
  title: string;
  uid: string;
  artwork: string;
  preview: string;
  markup_cents: number;
  published: boolean;
};
const price = z.number().finite().nonnegative().max(100000);
const quoteSchema = z.object({
  quotes: z
    .array(
      z.object({
        products: z
          .array(
            z.object({
              productUid: uid,
              quantity: z.literal(1),
              price,
              currency: z.literal("USD"),
            }),
          )
          .length(1),
        shipmentMethods: z.array(
          z.object({
            shipmentMethodUid: z.string().min(1),
            name: z.string(),
            price,
            currency: z.string(),
            isPrivate: z.boolean().optional(),
          }),
        ),
      }),
    )
    .length(1),
});
export function calculate(
  raw: unknown,
  product: Product,
  rate: number,
  method?: string,
  design?: PrintSpec,
) {
  const parsed = quoteSchema.safeParse(raw);
  if (!parsed.success || !Number.isFinite(rate) || rate <= 0)
    throw new PrintError(
      "No supported USD quote for this product and destination.",
    );
  const q = parsed.data.quotes[0]!,
    item = q.products[0]!;
  const shipping = q.shipmentMethods
    .filter(
      (m) =>
        m.isPrivate !== false &&
        m.currency === "USD" &&
        (!method || method === m.shipmentMethodUid),
    )
    .sort((a, b) => a.price - b.price)[0];
  if (item.productUid !== product.uid || !item.price || !shipping)
    throw new PrintError("No matching shipping quote. Check the destination.");
  const print = Math.ceil(item.price * 100 - 1e-8),
    delivery = Math.ceil(shipping.price * 100 - 1e-8);
  const goods = Math.ceil((print + product.markup_cents) * rate),
    freight = Math.ceil(delivery * rate);
  const customization = design ? Math.ceil(design.feeCents * rate) : 0;
  const total = goods + freight + customization;
  if (!Number.isSafeInteger(total) || total < 100 || total > 200000000)
    throw new PrintError("Price outside checkout limits.");
  return {
    ...(design ? { design, customization } : {}),
    goods,
    freight,
    total,
    print,
    delivery,
    rate,
    method: shipping.shipmentMethodUid,
    name: shipping.name,
  };
}
export type Quote = ReturnType<typeof calculate>;
export type PrintOrder = {
  id: string;
  buyer: string;
  product: string;
  state: string;
  recipient: z.infer<typeof recipient> & { email: string };
  environment: string;
  tracker: string | null;
  quote: Quote;
  supplier_id: string | null;
  tracking: { status: string; codes: string[] } | null;
  created_at: string;
};
export function breakdown(q: Quote) {
  return {
    goods: q.goods, freight: q.freight, total: q.total, name: q.name,
    ...(q.design ? { customization: q.customization } : {}),
  };
}
export function canSubmit(order: PrintOrder, live: boolean, fresh: Quote) {
  return (
    live &&
    order.environment === "production" &&
    order.state === "paid" &&
    !!order.tracker &&
    !order.supplier_id &&
    fresh.design?.version === order.quote.design?.version &&
    fresh.method === order.quote.method &&
    fresh.print + fresh.delivery <= order.quote.print + order.quote.delivery &&
    fresh.total <= order.quote.total
  );
}
export function confirmedPayment(data: unknown, order: {tracker:string|null;quote:{total:number}}) {
  const tracker = z
    .object({
      token: z.string().min(1),
      state: z.literal("TRACKER_ENDED"),
      refunded: z.literal(false).optional(),
      refunded_amount: z.literal(0).optional(),
      disputed: z.literal(false).optional(),
      purchase_totals: z.object({
        base_amount: z.number().int(),
        currency: z.literal("PKR"),
        grand_total: z.number().int().optional(),
      }),
    })
    .safeParse(data);
  if (!tracker.success) return false;
  const t = tracker.data,
    amount = t.purchase_totals;
  return (
    t.token === order.tracker &&
    amount.base_amount === order.quote.total &&
    (amount.grand_total ?? amount.base_amount) === order.quote.total
  );
}
export function shipment(data: unknown, o: PrintOrder) {
  const d = z
    .object({
      id: z.string(),
      orderReferenceId: z.string(),
      fulfillmentStatus: z.string(),
      shipment: z
        .object({
          packages: z
            .array(z.object({ trackingCode: z.string().nullish() }))
            .nullish(),
        })
        .nullish(),
    })
    .parse(data);
  if (d.id !== o.supplier_id || d.orderReferenceId !== o.id)
    throw new PrintError("Shipment reference mismatch.");
  return {
    status: d.fulfillmentStatus,
    codes:
      d.shipment?.packages?.flatMap((p) =>
        p.trackingCode ? [p.trackingCode] : [],
      ) ?? [],
  };
}
