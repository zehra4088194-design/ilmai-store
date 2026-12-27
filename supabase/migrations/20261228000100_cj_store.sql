-- CJ international catalog. Only trusted server code reads costs and customer data.
create table public.cj_settings (
  id boolean primary key default true check(id),
  auto_sync boolean not null default true,
  auto_hide boolean not null default true,
  lease uuid,
  locked_until timestamptz not null default 'epoch',
  last_run timestamptz,
  report jsonb not null default '{}'::jsonb
);
insert into public.cj_settings default values;
create table public.cj_products (
  id uuid primary key default gen_random_uuid(),
  pid text not null,
  origin text not null check (origin ~ '^[A-Z]{2}$'),
  title text not null,
  description text not null default '',
  images jsonb not null check(jsonb_typeof(images)='array'),
  cover text,
  variants jsonb not null check (jsonb_typeof(variants)='array' and jsonb_array_length(variants)>0),
  markup_cents integer not null check(markup_cents between 0 and 1000000),
  published boolean not null default false,
  stock_out boolean not null default false,
  checked_at timestamptz not null default now(),
  last_attempt timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(pid,origin)
);
create index cj_stock_rotation on public.cj_products(last_attempt,id);
create table public.cj_orders (
  id uuid primary key default gen_random_uuid(),
  buyer uuid not null references auth.users(id),
  product uuid not null references public.cj_products(id),
  vid text not null,
  quantity int not null check(quantity between 1 and 10),
  recipient jsonb not null,
  quote jsonb not null,
  environment text not null check(environment in ('sandbox','production')),
  state text not null default 'quoted' check(state in
    ('quoted','initializing','payment_pending','paid','sending','submitted','review','declined','closed')),
  tracker text unique,
  supplier_id text unique,
  approved_by uuid,
  paid_at timestamptz,
  decision_at timestamptz,
  tracking jsonb,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  check (state not in ('paid','declined','sending','submitted','review','closed')
    or (paid_at is not null and tracker is not null)),
  check (state not in ('sending','submitted','review','closed') or
    (environment='production' and approved_by is not null and decision_at is not null)),
  check ((supplier_id is not null) = (state in ('submitted','closed')))
);
create index cj_by_buyer on public.cj_orders(buyer,created_at desc);
create index cj_refresh on public.cj_orders(state,checked_at);
create index cj_holds on public.cj_orders(product,vid,state);
alter table public.cj_products enable row level security;
alter table public.cj_orders enable row level security;
alter table public.cj_settings enable row level security;
revoke all on public.cj_products,public.cj_orders,public.cj_settings from public, anon, authenticated;
grant select,insert,update on public.cj_products,public.cj_orders to service_role;
grant select,update on public.cj_settings to service_role;
grant delete on public.cj_orders to service_role;

-- Serialize checkout reservations for a variant. A slow/expired payment can never
-- book anything: availability and payment are checked again on admin approval.
create function public.cj_begin_checkout(p_id uuid, p_buyer uuid, p_environment text, p_available int)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  o public.cj_orders%rowtype;
  p public.cj_products%rowtype;
  held integer;
begin
  select * into o from public.cj_orders where id=p_id and buyer=p_buyer
    and environment=p_environment and state='quoted' and tracker is null
    and created_at>now()-interval '10 minutes' for update;
  if not found or p_available is null then return false; end if;
  select * into p from public.cj_products where id=o.product and published and not stock_out for update;
  if not found or p.pid is distinct from o.quote->>'pid' or p.origin is distinct from o.quote->>'origin'
    or not exists(select 1 from jsonb_array_elements(p.variants) v where v->>'vid'=o.vid
      and v->>'sku'=o.quote->>'sku' and (v->>'stock')::int>0) then return false; end if;
  select coalesce(sum(quantity),0) into held from public.cj_orders where product=o.product and vid=o.vid
    and environment=p_environment and (state in ('paid','sending','review')
      or (state in ('payment_pending','initializing') and created_at>now()-interval '30 minutes')
      or (state='submitted' and decision_at>now()-interval '15 minutes'));
  if held+o.quantity>p_available then return false; end if;
  update public.cj_orders set state='initializing' where id=p_id;
  return true;
end $$;
revoke all on function public.cj_begin_checkout(uuid,uuid,text,int) from public,anon,authenticated;
grant execute on function public.cj_begin_checkout(uuid,uuid,text,int) to service_role;

-- Keep the existing requests view unchanged for older releases.
create view public.admin_requests_with_cj with (security_invoker=true) as
  select kind,id,created_at,title,detail,state,bucket from public.admin_requests
  union all select 'cj',id,paid_at,concat('CJ · ',quote->>'title'),
    concat_ws(' · ',quote->>'sku','× '||quantity,recipient->>'country',
      'PKR '||((quote->>'total')::numeric/100)::numeric(14,2),environment),
    state,case when state='declined' then 'declined' when state in ('paid','review','sending')
      then 'pending' else 'accepted' end
  from public.cj_orders where state in ('paid','sending','review','submitted','closed','declined');
revoke all on public.admin_requests_with_cj from public,anon,authenticated;
grant select on public.admin_requests_with_cj to service_role;
