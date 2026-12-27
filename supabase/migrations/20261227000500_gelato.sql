-- Isolated from domestic inventory, COD and marketplace fulfillment.
create table public.gelato_products (
 id uuid primary key default gen_random_uuid(),
 title text not null,
 uid text not null,
 artwork text not null,
 preview text not null,
 markup_cents integer not null check (markup_cents >= 0),
 published boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.gelato_orders (
 id uuid primary key,
 buyer uuid not null references auth.users(id),
 product uuid not null references public.gelato_products(id),
 recipient jsonb not null,
 quote jsonb not null,
 environment text not null check (environment in ('sandbox','production')),
 state text not null default 'quoted' check (state in
 ('quoted','initializing','payment_pending','paid','sending','review','submitted','declined','closed')),
 tracker text unique,
 supplier_id text unique,
 approved_by uuid,
 paid_at timestamptz,
 tracking jsonb,
 checked_at timestamptz,
 created_at timestamptz not null default now(),
 check (state not in ('sending','submitted','review','closed') or
 (environment='production' and approved_by is not null and paid_at is not null and tracker is not null))
);
create index gelato_buyer_orders on public.gelato_orders(buyer,created_at desc);
create index gelato_sync on public.gelato_orders(state,checked_at);
alter table public.gelato_products enable row level security;
alter table public.gelato_orders enable row level security;
revoke all on public.gelato_products,public.gelato_orders from public,anon,authenticated;
grant select,insert,update on public.gelato_products,public.gelato_orders to service_role;
grant delete on public.gelato_orders to service_role;
