// Run with PGlite installed in an isolated test directory. No external database is used.
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const db = new PGlite();
const u = (i) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const run = (s) => db.exec(s);
const one = async (s) => (await db.query(s)).rows[0];
await run(`create role anon;create role authenticated;create role service_role bypassrls;
create table products(id uuid primary key,metadata jsonb,seller_id uuid,slug text,product_type text,status text);
create table product_variants(id uuid primary key,product_id uuid,sku text, requires_shipping boolean default true);
create table inventory_items(variant_id uuid primary key,quantity_available int check(quantity_available>=0));
create table inventory_reservations(variant_id uuid,order_id uuid,status text,quantity int);
create table orders(id uuid primary key,metadata jsonb,status text,fulfillment_status text);
create table gelato_products(id uuid primary key,uid text,published boolean);
grant select,insert,update on all tables in schema public to service_role;
insert into products values
('${u(1)}','{"fulfillment_mode":"markaz","markaz":{"id":"12","skus":["MKZ-12-1","MKZ-12-2"]},"cover_media_id":"kept"}',null,'markaz-12','physical','published'),
('${u(2)}','{"fulfillment_mode":"hhc","hhc":{"id":8,"skus":{"HHC-8-0":{"product_id":8}}}}',null,'hhc-8','physical','draft');
insert into product_variants values ('${u(11)}','${u(1)}','MKZ-12-1',true),('${u(12)}','${u(1)}','MKZ-12-2',true),('${u(13)}','${u(2)}','HHC-8-0',true);
insert into inventory_items values ('${u(11)}',1),('${u(12)}',2),('${u(13)}',5);
insert into gelato_products values ('${u(3)}','mug',true);
insert into orders values ('${u(20)}','{}','pending','unfulfilled');
insert into inventory_reservations values ('${u(11)}','${u(20)}','reserved',2);`);
await run(
  readFileSync(
    "supabase/migrations/20261227000600_supplier_availability.sql",
    "utf8",
  ),
);
await run("set role service_role");
const stock = async (i) =>
  (
    await one(
      "select quantity_available n from inventory_items where variant_id='" +
        u(i) +
        "'",
    )
  ).n;
const product = async (i) =>
  one("select status,metadata from products where id='" + u(i) + "'");
const markaz = async (q) =>
  (
    await one(
      `select public.apply_supplier_stock('markaz','${u(1)}','12','${JSON.stringify(q)}',null,null) info`,
    )
  ).info;
assert.deepEqual(await markaz({ "MKZ-12-1": 7 }), {
  updated: 1,
  hidden: false,
});
assert.equal(await stock(11), 5);
assert.equal(await stock(12), 2);
await markaz({ "MKZ-12-1": 7 });
assert.equal(await stock(11), 5);
await assert.rejects(markaz({ "MKZ-12-1": 8, "MKZ-12-9": 6 }));
assert.equal(await stock(11), 5);
await assert.rejects(markaz({ "MKZ-12-1": -1 }));
await assert.rejects(markaz({ "MKZ-12-1": null }));
assert.equal((await markaz({ "MKZ-12-1": 0 })).hidden, false);
assert.equal((await markaz({ "MKZ-12-1": 0, "MKZ-12-2": 0 })).hidden, true);
await run(
  `update inventory_items set quantity_available=quantity_available+2 where variant_id='${u(11)}';update inventory_reservations set status='released';`,
);
assert.equal(await stock(11), 0);
await run(
  "update supplier_stock_settings set auto_hide=false where provider='markaz'",
);
assert.equal((await product(1)).metadata.supplier_hidden, undefined);
await run(
  "update supplier_stock_settings set auto_hide=true where provider='markaz'",
);
assert.equal((await product(1)).metadata.supplier_hidden, true);
assert.equal((await markaz({ "MKZ-12-2": 9 })).hidden, false);
assert.equal((await product(1)).metadata.cover_media_id, "kept");
await run(
  `update supplier_stock_settings set lease='${u(50)}',locked_until=now()+interval '3 minutes' where provider<>'markaz'`,
);
const hhc = (lease, n) =>
  one(
    `select apply_supplier_stock('hhc','${u(2)}','8','{"HHC-8-0":${n}}',null,'${u(lease)}') info`,
  );
await assert.rejects(hhc(51, 0));
assert.equal((await hhc(50, 0)).info.hidden, true);
assert.equal((await hhc(50, 9)).info.hidden, false);
assert.equal((await product(2)).status, "draft");
const gelato = (o) =>
  one(
    `select apply_supplier_stock('gelato','${u(3)}','mug',null,${o},'${u(50)}') info`,
  );
assert.equal((await gelato(true)).info.hidden, true);
assert.equal((await gelato(false)).info.hidden, false);
for (const role of ["anon", "authenticated"]) {
  await run("set role " + role);
  await assert.rejects(markaz({ "MKZ-12-1": 0 }));
  await assert.rejects(one("select * from supplier_stock_settings"));
}
console.log(
  "PASS: atomic supplier inventory, pending holds, retry, release cap, rollback, auto-hide, drafts, restored availability, leases, cross-provider isolation, restricted access",
);
await db.close();
