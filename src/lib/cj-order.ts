import { z } from "zod";
import { CJError, cents, cjId, type Listing, type Variant } from "./cj";
import { recipient } from "./gelato";
export const address = recipient.refine(
  (r) =>
    (r.firstName + " " + r.lastName).length <= 50 &&
    r.state.length <= 50 &&
    r.city.length <= 50 &&
    r.postCode.length <= 20 &&
    !!countryName(r.country),
);
export const destinations =
  "AW AF AO AI AX AL AD AE AR AM AS AQ TF AG AU AT AZ BI BE BJ BQ BF BD BG BH BS BA BL BY BZ BM BO BR BB BN BT BV BW CF CA CC CH CL CN CI CM CD CG CK CO KM CV CR CU CW CX KY CY CZ DE DJ DM DK DO DZ EC EG ER EH ES EE ET FI FJ FK FR FO FM GA GB GE GG GH GI GN GP GM GW GQ GR GD GL GT GF GU GY HK HM HN HR HT HU ID IM IN IO IE IR IQ IS IL IT JM JE JO JP KZ KE KG KH KI KN KR KW LA LB LR LY LC LI LK LS LT LU LV MO MF MA MC MD MG MV MX MH MK ML MT MM ME MN MP MZ MR MS MQ MU MW MY YT NA NC NE NF NG NI NU NL NO NP NR NZ OM PK PA PN PE PH PW PG PL PR KP PT PY PS PF QA RE RO RU RW SA SD SN SG GS SH SJ SB SL SV SM SO PM RS SS ST SR SK SI SE SZ SX SC SY TC TD TG TH TJ TK TM TL TO TT TN TR TV TW TZ UG UA UM UY US UZ VA VC VE VG VI VN VU WF WS YE ZA ZM ZW".split(
    " ",
  );
export function countryName(code: string) {
  if (!destinations.includes(code)) return;
  const name = new Intl.DisplayNames(["en"], {
    type: "region",
    fallback: "none",
  }).of(code);
  return name && name.length <= 50 && code !== "ZZ" ? name : undefined;
}
export function freshOption(
  p: Listing,
  variants: Variant[],
  vid: string,
  quantity: number,
) {
  const local = p.variants.find((v) => v.vid === vid),
    live = variants.find((v) => v.vid === vid);
  if (
    !p.published ||
    p.stock_out ||
    !local ||
    !live ||
    live.sku !== local.sku ||
    !local.stock ||
    !live.stock ||
    Math.min(local.stock, live.stock) < quantity
  )
    throw new CJError("This option is no longer available in that quantity.");
  return live;
}
export function costs(
  raw: unknown,
  p: Listing,
  v: Variant,
  qty: number,
  rate: number,
  method?: string,
) {
  const choices = z
    .array(
      z.object({
        logisticName: z.string().trim().min(1).max(50),
        logisticAging: z.string().nullish(),
        logisticPrice: z.unknown(),
      }),
    )
    .parse(raw);
  const shipping = choices
    .filter((m) => !method || m.logisticName === method)
    .map((m) => ({
      name: m.logisticName,
      days: m.logisticAging,
      amount: cents(m.logisticPrice),
    }))
    .sort((a, b) => a.amount - b.amount)[0];
  if (!shipping)
    throw new CJError("No supported shipping route to this destination.");
  const supply = v.cost * qty,
    goods = Math.ceil((supply + qty * p.markup_cents) * rate),
    freight = Math.ceil(shipping.amount * rate);
  const total = goods + freight;
  if (
    !Number.isInteger(qty) ||
    qty < 1 ||
    qty > 10 ||
    !(rate > 0) ||
    !Number.isSafeInteger(total) ||
    total < 100 ||
    total > 200000000
  )
    throw new CJError("Price outside checkout limits.");
  return {
    title: p.title,
    origin: p.origin,
    pid: p.pid,
    sku: v.sku,
    option: v.name,
    goods,
    freight,
    total,
    rate,
    supply,
    shipping: shipping.amount,
    name: shipping.name,
    days: shipping.days,
  };
}
export type CJQuote = ReturnType<typeof costs>;
export type CJOrder = {
  id: string;
  product: string;
  vid: string;
  buyer: string;
  quantity: number;
  recipient: z.infer<typeof address> & { email: string };
  state: string;
  environment: string;
  tracker: string | null;
  supplier_id: string | null;
  quote: CJQuote;
  created_at: string;
  paid_at: string | null;
  approved_by: string | null;
  tracking: { status: string; codes: string[] } | null;
};
export function preflight(o: CJOrder, q: CJQuote) {
  const prev = o.quote;
  if (
    q.pid !== prev.pid ||
    q.origin !== prev.origin ||
    q.sku !== prev.sku ||
    q.name !== prev.name ||
    q.supply + q.shipping > prev.supply + prev.shipping ||
    q.total > prev.total
  )
    throw new CJError(
      "Cost, option or delivery changed. Review the order before proceeding.",
    );
}
export function allowSend(o: CJOrder, env: string) {
  return (
    env === "production" &&
    o.environment === "production" &&
    o.state === "paid" &&
    !!o.paid_at &&
    !!o.tracker &&
    !o.supplier_id &&
    !o.approved_by
  );
}
export function orderPayload(o: CJOrder) {
  const a = o.recipient;
  const shippingCountry = countryName(a.country);
  if (!shippingCountry) throw new CJError("Check destination country.");
  return {
    orderNumber: o.id,
    shippingZip: a.postCode,
    shippingCountryCode: a.country,
    shippingCountry,
    shippingProvince: a.state,
    shippingCity: a.city,
    shippingPhone: a.phone,
    shippingCustomerName: a.firstName + " " + a.lastName,
    shippingAddress: a.addressLine1,
    ...(a.email.length <= 50 ? { email: a.email } : {}),
    logisticName: o.quote.name,
    fromCountryCode: o.quote.origin,
    orderFlow: 1,
    shopLogisticsType: 2,
    products: [{ vid: o.vid, quantity: o.quantity, storeLineItemId: o.id }],
  };
}
export function createdCJ(raw: unknown, reference: string) {
  const data = z
    .object({
      orderNumber: z.literal(reference),
      orderId: cjId,
      logisticsMiss: z
        .union([z.literal(false), z.literal("false"), z.literal("")])
        .nullish(),
    })
    .parse(raw);
  return data.orderId;
}
export function trackCJ(raw: unknown, o: CJOrder) {
  const d = z
    .object({
      orderId: cjId,
      orderNum: z.string().nullish(),
      orderNumber: z.string().nullish(),
      orderStatus: z.string().min(1).max(80),
      trackNumber: z.string().max(250).nullish(),
    })
    .parse(raw);
  const reference = d.orderNum || d.orderNumber;
  if (o.supplier_id ? d.orderId !== o.supplier_id : reference !== o.id)
    throw new CJError("CJ tracking reference mismatch.");
  if (reference && reference !== o.id)
    throw new CJError("CJ order number mismatch.");
  return {
    supplier_id: d.orderId,
    tracking: {
      status: d.orderStatus,
      codes: d.trackNumber ? [d.trackNumber] : [],
    },
  };
}

export type Offer = {
  id: string;
  title: string;
  description: string;
  category: string;
  brand: string;
  preview: string;
  images: string[];
  options: {
    vid: string;
    name: string;
    image: string;
    price: number;
    limit: number;
  }[];
};
