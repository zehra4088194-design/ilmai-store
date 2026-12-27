import { z } from "zod";
export const bulkInput = z
  .object({
    action: z.enum(["published", "draft", "delete"]),
    items: z
      .array(
        z.object({
          id: z.string().uuid(),
          source: z.enum(["store", "cj", "gelato"]),
          status: z.enum(["published", "draft", "archived"]),
        }),
      )
      .min(1)
      .max(40),
    confirmDelete: z.literal(true).optional(),
  })
  .refine((v) => v.action !== "delete" || v.confirmDelete);
export type Key = z.infer<typeof bulkInput>["items"][number];
export type Row = Key & {
  title: string;
  group: string;
  info: string;
  price: string;
  url: string;
  live: string;
  stock: string;
  label: string;
};
export const keyOf = (p: Key) => p.source + "/" + p.id;
export function toggleSet(
  previous: Set<string>,
  rows: Key[],
  included: boolean,
) {
  const selected = new Set(previous);
  for (const p of rows) {
    if (included) selected.add(keyOf(p));
    else selected.delete(keyOf(p));
  }
  return selected;
}
export function filterRows(
  rows: Row[],
  query: string,
  source: string,
  status: string,
  brand: string,
) {
  const q = query.trim().toLowerCase();
  return rows.filter(
    (p) =>
      (!source || source === p.group) &&
      (!status || status === p.status) &&
      (!brand || brand === p.label) &&
      (!q ||
        [p.title, p.info, p.label, p.group]
          .join(" ")
          .toLowerCase()
          .includes(q)),
  );
}
