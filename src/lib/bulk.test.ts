import test from "node:test";
import assert from "node:assert/strict";
import { type Row, bulkInput, filterRows, toggleSet, keyOf } from "./bulk";
const rows = Array.from(
  { length: 131 },
  (_, i): Row => ({
    id: "00000000-0000-4000-8000-" + String(i).padStart(12, "0"),
    title: "Watch",
    source: "cj",
    group: "CJ",
    label: i < 75 ? "A" : "B",
    info: "Blue",
    stock: "",
    url: "",
    live: "",
    price: "",
    status: "draft",
  }),
);
test("selection covers filtered rows across pages, keeping other picks", () => {
  const picked = toggleSet(new Set(), rows.slice(100), true);
  const expanded = toggleSet(
    picked,
    filterRows(rows, "blue", "CJ", "draft", "A"),
    true,
  );
  assert.equal(expanded.size, 106);
  assert.equal(toggleSet(expanded, rows.slice(0, 75), false).size, 31);
  assert.notEqual(keyOf(rows[0]!), keyOf({ ...rows[0]!, source: "store" }));
});
test("bulk deletion requires confirmation and bounded batches, no arbitrary sources", () => {
  const body = { action: "delete", items: rows.slice(0, 40) };
  assert.equal(bulkInput.safeParse(body).success, false);
  assert.ok(bulkInput.safeParse({ ...body, confirmDelete: true }).success);
  assert.equal(
    bulkInput.safeParse({ ...body, action: "draft", items: rows }).success,
    false,
  );
  assert.equal(
    bulkInput.safeParse({
      ...body,
      action: "draft",
      items: [{ ...rows[0], source: "admins" }],
    }).success,
    false,
  );
});
