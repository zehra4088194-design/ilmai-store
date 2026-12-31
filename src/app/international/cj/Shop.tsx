"use client";
import { StoreBrand } from "@/components/store/brand";
import { useCallback, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getTurnstileToken } from "@/lib/recaptcha-client";
import type { Offer } from "@/lib/cj-order";

type Quote = {
  id: string;
  name: string;
  goods: number;
  freight: number;
  total: number;
  days?: string;
};
type Receipt = {
  id: string;
  title: string;
  option: string;
  qty: number;
  state: string;
  env: string;
  total: number;
  tracking: null | { status: string; codes: string[] };
};
type Cursor = { offset: number; index: number };
type Props = {
  countries: { code: string; name: string }[];
  signed: boolean;
  checkout: boolean;
  sandbox: boolean;
  orders: Receipt[];
  item?: string;
  returned?: string;
};
const button =
  "rounded-full bg-teal-800 px-6 py-3 text-sm font-bold text-white transition hover:bg-teal-900 disabled:opacity-50";
const field =
  "w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-base text-slate-950";
const money = (v: number) => "PKR " + (v / 100).toFixed(2);
const fields = [
  ["firstName", "First name", "given-name"],
  ["lastName", "Last name", "family-name"],
  ["addressLine1", "Street address", "street-address"],
  ["city", "City", "address-level2"],
  ["state", "Province / state", "address-level1"],
  ["postCode", "Postal code", "postal-code"],
  ["phone", "Phone including + and country code", "tel"],
] as const;
async function post<T>(body: object): Promise<T> {
  const res = await fetch("/api/international/cj", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-store-action": "cj" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Please try again later.");
  return data;
}
function combine(prev: Offer[], more: Offer[]) {
  const list = new Map(prev.map((p) => [p.id, p]));
  for (const p of more) {
    const old = list.get(p.id);
    const options = new Map(
      [...(old?.options ?? []), ...p.options].map((v) => [v.vid, v]),
    );
    list.set(p.id, { ...p, options: [...options.values()] });
  }
  return Array.from(list.values());
}
function Photo({ url, title }: { url: string; title: string }) {
  if (!url)
    return (
      <div className="grid aspect-square w-full place-content-center rounded-2xl bg-slate-100">
        Photo unavailable
      </div>
    );
  // Supplier URLs are validated on import. Custom covers may be signed storage URLs.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={title}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="aspect-square w-full rounded-2xl bg-slate-100 object-contain"
    />
  );
}
export default function Shop({
  countries,
  signed,
  checkout,
  sandbox,
  orders,
  item,
  returned,
}: Props) {
  const [country, setCountry] = useState(""),
    [items, setItems] = useState<Offer[]>([]),
    [cursor, setCursor] = useState<Cursor | null>(null);
  const [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [category, setCategory] = useState("");
  const [selection, setSelection] = useState<{
      id: string;
      vid: string;
      qty: number;
      photo: string;
    } | null>(null),
    [quote, setQuote] = useState<Quote | null>(null);
  const lock = useRef(false),
    checked = useRef(""),
    router = useRouter();
  const run = useCallback(async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNote("");
    try {
      await fn();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Please try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);
  const refresh = useCallback(
    (id: string) =>
      run(async () => {
        await post({ action: "refresh", id });
        router.refresh();
        setNote("Order status checked.");
      }),
    [router, run],
  );
  useEffect(() => {
    if (returned && signed && checked.current !== returned) {
      checked.current = returned;
      void refresh(returned);
    }
  }, [returned, signed, refresh]);
  const load = (destination: string, position?: Cursor) =>
    run(async () => {
      if (!position) {
        setCountry(destination);
        setCursor(null);
        setCategory("");
        setItems([]);
        setSelection(null);
        setQuote(null);
      }
      if (!destination) return;
      setCursor(position ?? { offset: 0, index: 0 });
      const data = await post<{ items: Offer[]; next: Cursor | null }>({
        action: "browse",
        item,
        destination,
        ...position,
      });
      setItems((prev) => combine(position ? prev : [], data.items));
      setCursor(data.next);
    });
  const chosen = items.find((p) => p.id === selection?.id);
  const option = chosen?.options.find((v) => v.vid === selection?.vid);
  const destination = countries.find((c) => c.code === country)?.name;
  const select = (p: Offer, v = p.options[0]!) => {
    setSelection({ id: p.id, vid: v.vid, qty: 1, photo: v.image || p.preview });
    setQuote(null);
    setNote("");
  };
  const list = items.filter((p) => !category || p.category === category);
  const login =
    "/login?next=" +
    encodeURIComponent(
      "/international/cj" + (item ? "?item=" + encodeURIComponent(item) : ""),
    );
  return (
    <main className="mx-auto max-w-6xl space-y-7 px-4 py-8 text-slate-900 md:px-8">
      <StoreBrand />
      <section className="grid items-end gap-6 rounded-[2rem] bg-slate-950 p-7 text-white md:grid-cols-[1.5fr_1fr] md:p-10">
        <div>
          <Link
            href="/international"
            className="text-sm font-semibold text-teal-200"
          >
            ← International store
          </Link>
          <h1 className="my-3 text-4xl font-semibold tracking-tight md:text-5xl">
            Global finds
          </h1>
          <p className="max-w-lg text-slate-300">
            Choose your shipping country to see available CJ products. We check
            delivery again with your postal code before payment.
          </p>
        </div>
        <label className="space-y-2 text-sm font-bold">
          <span>Deliver to</span>
          <select
            className={field}
            value={country}
            disabled={busy}
            onChange={(e) => void load(e.target.value)}
          >
            <option value="">Choose a country</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </section>
      {item && (
        <Link
          href="/international/cj"
          className="inline-block font-bold text-teal-800"
        >
          Browse all CJ products →
        </Link>
      )}
      {(note || busy) && (
        <p
          className="sticky top-3 z-10 rounded-2xl bg-teal-50 p-4 font-semibold text-teal-950 shadow-sm"
          role="status"
        >
          {busy ? "Checking availability and order details…" : note}
        </p>
      )}
      {country &&
        (!chosen || !selection || !option ? (
          <section className="space-y-6">
            {items.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl font-bold">
                  Shipping to {destination}
                </h2>
                <select
                  aria-label="Category"
                  className={field + " max-w-xs"}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">All categories loaded</option>
                  {Array.from(new Set(items.map((i) => i.category))).map(
                    (name) => (
                      <option key={name}>{name}</option>
                    ),
                  )}
                </select>
              </div>
            )}
            {!items.length && !busy && !note && (
              <p>
                {cursor
                  ? "No matches in this batch. Check more products below."
                  : "No products are currently available for this destination."}
              </p>
            )}
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((p) => (
                <button
                  key={p.id}
                  disabled={busy}
                  className="rounded-3xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:shadow-lg"
                  onClick={() => select(p)}
                >
                  <Photo url={p.preview} title={p.title} />
                  <p className="mt-4 text-xs font-bold uppercase tracking-widest text-teal-800">
                    {[p.brand, p.category].filter(Boolean).join(" · ")}
                  </p>
                  <h3 className="my-2 line-clamp-2 text-lg font-semibold">
                    {p.title}
                  </h3>
                  <span className="font-bold">
                    {p.options.some((v) => v.limit > 0)
                      ? "From USD " +
                        (
                          Math.min(...p.options.map((v) => v.price)) / 100
                        ).toFixed(2)
                      : "Sold out"}
                  </span>{" "}
                  · {p.options.length} options loaded
                </button>
              ))}
            </div>
            {cursor && (
              <button
                disabled={busy}
                className={button}
                onClick={() => void load(country, cursor)}
              >
                Check more products &amp; options
              </button>
            )}
          </section>
        ) : (
          <section className="grid gap-7 md:grid-cols-2">
            <div>
              <button
                disabled={busy}
                className="mb-4 font-bold text-teal-800"
                onClick={() => {
                  setSelection(null);
                  setQuote(null);
                  setNote("");
                }}
              >
                ← Back to results
              </button>
              <Photo url={selection.photo} title={chosen.title} />
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {Array.from(
                  new Set([chosen.preview, option.image, ...chosen.images]),
                )
                  .filter(Boolean)
                  .map((src, i) => (
                    <button
                      key={src}
                      className="w-16 shrink-0 rounded-2xl border"
                      aria-label={"View photo " + (i + 1)}
                      onClick={() => setSelection({ ...selection, photo: src })}
                    >
                      <Photo url={src} title="" />
                    </button>
                  ))}
              </div>
              <p className="mt-5 whitespace-pre-line break-words text-sm text-slate-600">
                {chosen.description}
              </p>
            </div>
            <div className="space-y-4 rounded-3xl border bg-white p-5 md:p-7">
              <p className="text-sm font-semibold text-teal-800">
                Delivering to {destination}
              </p>
              <h2 className="text-2xl font-bold">{chosen.title}</h2>
              <p className="text-xl font-bold">
                USD {(option.price / 100).toFixed(2)} per item
              </p>
              <label className="block">
                Available options
                <select
                  disabled={busy}
                  className={field}
                  value={option.vid}
                  onChange={(e) =>
                    select(
                      chosen,
                      chosen.options.find((v) => v.vid === e.target.value),
                    )
                  }
                >
                  {chosen.options.map((v) => (
                    <option key={v.vid} value={v.vid}>
                      {v.name} · USD {(v.price / 100).toFixed(2)}
                      {v.limit ? "" : " · Sold out"}
                    </option>
                  ))}
                </select>
              </label>
              {!option.limit ? (
                <p>Sold out</p>
              ) : !checkout ? (
                <p>Card checkout is not open yet.</p>
              ) : !signed ? (
                <Link
                  href={login}
                  className="block font-semibold text-teal-800"
                >
                  Sign in to get a shipping quote →
                </Link>
              ) : (
                <form
                  className="space-y-4"
                  onChange={() => setQuote(null)}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const address = Object.fromEntries(
                      new FormData(e.currentTarget),
                    );
                    void run(async () =>
                      setQuote(
                        await post<Quote>({
                          action: "quote",
                          address: { ...address, country },
                          id: chosen.id,
                          vid: option.vid,
                          quantity: selection.qty,
                        }),
                      ),
                    );
                  }}
                >
                  <fieldset
                    className="grid gap-3 sm:grid-cols-2"
                    disabled={busy}
                  >
                    <label className="sm:col-span-2">
                      Quantity
                      <select
                        className={field}
                        value={selection.qty}
                        onChange={(e) =>
                          setSelection({
                            ...selection,
                            qty: Number(e.target.value),
                          })
                        }
                      >
                        {Array.from({ length: option.limit }, (_, i) => (
                          <option key={i}>{i + 1}</option>
                        ))}
                      </select>
                    </label>
                    {fields.map(([name, label, ac]) => (
                      <label
                        key={name}
                        className={
                          "text-sm font-semibold " +
                          (["addressLine1", "phone"].includes(name)
                            ? "sm:col-span-2"
                            : "")
                        }
                      >
                        {label}
                        <input
                          className={field}
                          name={name}
                          autoComplete={ac}
                          maxLength={
                            name === "postCode"
                              ? 20
                              : name === "addressLine1"
                                ? 100
                                : 50
                          }
                          type={name === "phone" ? "tel" : "text"}
                          placeholder={
                            name === "phone" ? "+923001234567" : undefined
                          }
                          required={
                            name !== "state" ||
                            ["US", "CA", "AU"].includes(country)
                          }
                        />
                      </label>
                    ))}
                  </fieldset>
                  <p className="text-sm text-slate-600">
                    Your postal code is used to check shipping. We share your
                    delivery details with CJ when the store confirms your order.
                    Charged in PKR. Local duties may apply. Fulfilment requires
                    store approval after payment.
                  </p>
                  <button className={button} disabled={busy}>
                    Get delivery quote
                  </button>
                  {quote && (
                    <div className="space-y-2 rounded-2xl bg-slate-50 p-4">
                      <p>
                        {quote.name}
                        {quote.days ? " · " + quote.days + " days" : ""}
                      </p>
                      <p>
                        Items {money(quote.goods)} · Shipping{" "}
                        {money(quote.freight)}
                      </p>
                      <p className="text-xl font-bold">
                        Total {money(quote.total)}
                      </p>
                      <p className="text-sm">Quote valid for 10 minutes</p>
                      <button
                        type="button"
                        className={button}
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            const result = await post<{ url: string }>({
                              action: "pay",
                              id: quote.id,
                              turnstileToken:
                                await getTurnstileToken("checkout"),
                            });
                            window.location.assign(result.url);
                          })
                        }
                      >
                        {sandbox ? "Test card checkout" : "Pay with Safepay"}
                      </button>
                    </div>
                  )}
                </form>
              )}
            </div>
          </section>
        ))}
      {orders.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Your CJ orders</h2>
          {orders.map((o) => (
            <article
              className="space-y-2 rounded-2xl border bg-white p-5"
              key={o.id}
            >
              <h3 className="font-bold">
                {o.title} · {o.option} × {o.qty}
              </h3>
              <p className="break-all text-xs">{o.id}</p>
              <p>
                {money(o.total)} · {o.env === "sandbox" ? "Test · " : ""}
                {o.state === "paid"
                  ? "Paid, awaiting store approval"
                  : o.state === "review" || o.state === "sending"
                    ? "Being reviewed"
                    : o.state.replaceAll("_", " ")}
              </p>
              {o.tracking && (
                <p>
                  {o.tracking.status} {o.tracking.codes.join(", ")}
                </p>
              )}
              {["payment_pending", "submitted"].includes(o.state) && (
                <button
                  className="text-sm font-bold text-teal-800"
                  disabled={busy}
                  onClick={() => void refresh(o.id)}
                >
                  Refresh status
                </button>
              )}
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
