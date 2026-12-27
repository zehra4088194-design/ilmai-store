import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// Isolated throwaway PostgreSQL. No credentials or external tables.
const db = new PGlite();
const id = (i) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const run = (sql) => db.exec(sql);
const one = async (sql) => (await db.query(sql)).rows[0];
await run(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ('${id(1)}');
create table public.categories(id uuid primary key);
create view public.admin_requests as select 'order'::text kind,gen_random_uuid() id,now() created_at,'local' title,''::text detail,'pending' state,'pending' bucket;
grant select on public.admin_requests to service_role;`);
await run(
  readFileSync("supabase/migrations/20261228000100_cj_store.sql", "utf8"),
);
await run("set role service_role");
await run(
  `insert into cj_products(id,pid,origin,title,images,variants,markup_cents) values ('${id(2)}','p','CN','Watch','[]','[{"vid":"v","sku":"test","stock":1}]',500)`,
);
for (const i of [3, 4, 5])
  await run(`insert into cj_orders(id,buyer,product,vid,quantity,recipient,quote,environment)
values ('${id(i)}','${id(1)}','${id(2)}','v',1,'{}','{"title":"Watch","sku":"test","pid":"p","origin":"CN","total":40000}','${i === 5 ? "sandbox" : "production"}')`);
const start = async (i, b = 1) =>
  (
    await one(
      `select cj_begin_checkout('${id(i)}','${id(b)}','production',1) ok`,
    )
  ).ok;
assert.equal(await start(3), false);
await run("update cj_products set published=true");
assert.equal(await start(3, 9), false);
assert.equal(await start(3), true);
assert.equal(await start(3), false);
assert.equal(await start(4), false);
assert.equal(await start(5), false);
await assert.rejects(run("update cj_orders set state='sending'"));
await run(
  `update cj_orders set state='paid',tracker='track_3',paid_at=now() where id='${id(3)}'`,
);
assert.equal(
  (
    await one(
      "select count(*) n from admin_requests_with_cj where bucket='pending'",
    )
  ).n,
  2,
);
const claim = async () =>
  (
    await db.query(
      `update cj_orders set state='sending',approved_by='${id(1)}',decision_at=now() where state='paid' and id='${id(3)}' and supplier_id is null returning id`,
    )
  ).rows.length;
assert.equal(await claim(), 1);
assert.equal(await claim(), 0);
await run("update cj_orders set state='review' where state='sending'");
assert.equal(await claim(), 0);
await run(
  "update cj_orders set state='submitted',supplier_id='CJ1' where state='review'",
);
assert.equal(
  (
    await one(
      "select count(*) n from admin_requests_with_cj where bucket='accepted'",
    )
  ).n,
  1,
);
await assert.rejects(
  run(
    `update cj_orders set state='sending',approved_by='${id(1)}',decision_at=now(),tracker='track_5',paid_at=now() where id='${id(5)}'`,
  ),
);
for (const role of ["anon", "authenticated"]) {
  await run("set role " + role);
  for (const table of [
    "cj_products",
    "cj_settings",
    "cj_import_jobs",
    "cj_orders",
    "admin_requests_with_cj",
  ])
    await assert.rejects(one("select * from " + table));
  await assert.rejects(start(3));
}
console.log(
  "PASS CJ database: draft, buyer isolation, holds, duplicate claims, review lock, requests, sandbox, permissions",
);
await db.close();
