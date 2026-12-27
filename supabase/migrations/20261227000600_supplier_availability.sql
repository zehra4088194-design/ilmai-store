-- Additive. Visibility is independent of the admin's draft/published decision.
create table public.supplier_stock_settings (
  provider text primary key check (provider in ('hhc','markaz','gelato')),
  auto_sync boolean not null default true,
  auto_hide boolean not null default true,
  lease uuid,
  locked_until timestamptz not null default 'epoch',
  resume_after uuid,
  last_run timestamptz,
  report jsonb not null default '{}'::jsonb,
  check (provider <> 'markaz' or not auto_sync)
);
alter table public.supplier_stock_settings enable row level security;
revoke all on public.supplier_stock_settings from public, anon, authenticated;
grant select,update on public.supplier_stock_settings to service_role;
insert into public.supplier_stock_settings(provider,auto_sync)
  values ('hhc',true),('gelato',true),('markaz',false);

alter table public.gelato_products
  add column stock_out boolean not null default false,
  add column stock_hidden boolean not null default false;
-- inventory_items already has service-only access. Never put counts in the public metadata.
alter table public.inventory_items add column supplier_quantity integer check(supplier_quantity >= 0);

-- A release can otherwise add a held item back after the supplier reported zero.
create function public.cap_supplier_release() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.inventory_items i set quantity_available = i.supplier_quantity
  where i.variant_id = new.variant_id and i.supplier_quantity is not null
    and i.quantity_available > i.supplier_quantity;
  return new;
end $$;
revoke all on function public.cap_supplier_release() from public, anon, authenticated;
create trigger supplier_release_cap after update of status on public.inventory_reservations
  for each row when (old.status='reserved' and new.status='released')
  execute function public.cap_supplier_release();

-- Never republish a draft. Only change the independent supplier visibility flag.
create function public.toggle_supplier_visibility() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.provider='gelato' then
    update public.gelato_products set stock_hidden=new.auto_hide where stock_out;
  else
    update public.products set metadata = case when new.auto_hide
      then metadata || '{"supplier_hidden":true}'::jsonb else metadata - 'supplier_hidden' end
    where seller_id is null and metadata->>'fulfillment_mode'=new.provider
      and metadata->>'supplier_out'='true';
  end if;
  return new;
end $$;
revoke all on function public.toggle_supplier_visibility() from public, anon, authenticated;
create trigger supplier_visibility after update of auto_hide on public.supplier_stock_settings
  for each row when (old.auto_hide is distinct from new.auto_hide)
  execute function public.toggle_supplier_visibility();

-- One transaction per product. The scheduler lease prevents a timed-out worker
-- overwriting a newer run. Markaz is an explicit admin upload, never a cron job.
create function public.apply_supplier_stock(
  p_provider text, p_id uuid, p_source text, p_quantities jsonb, p_out boolean, p_lease uuid
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  cfg public.supplier_stock_settings%rowtype;
  meta jsonb;
  next_meta jsonb;
  v record;
  units integer;
  held integer;
  sold_out boolean;
  touched integer := 0;
  total integer := 0;
  positive boolean := false;
begin
  select * into strict cfg from public.supplier_stock_settings where provider=p_provider for update;
  if p_provider <> 'markaz' and (p_lease is null or cfg.lease is distinct from p_lease
      or cfg.locked_until <= clock_timestamp()) then raise exception 'Expired sync lease'; end if;
  if p_provider = 'gelato' then
    if p_out is null then raise exception 'Missing availability'; end if;
    update public.gelato_products set stock_out=p_out, stock_hidden=cfg.auto_hide and p_out
      where id=p_id and uid=p_source;
    if not found then raise exception 'Gelato product changed'; end if;
    return jsonb_build_object('updated',1,'hidden',cfg.auto_hide and p_out);
  end if;
  if jsonb_typeof(p_quantities) is distinct from 'object' or p_quantities = '{}'::jsonb
     or p_source !~ '^[0-9]+$' then raise exception 'Bad inventory data'; end if;
  select metadata into strict meta from public.products where id=p_id and seller_id is null
    and product_type='physical' and slug=p_provider||'-'||p_source
    and metadata->>'fulfillment_mode'=p_provider and metadata->p_provider->>'id'=p_source for update;
  for v in
    select pv.id,pv.sku from public.product_variants pv where pv.product_id=p_id
      and pv.requires_shipping order by pv.id for update
  loop
    total:=total+1;
    if v.sku is null or not (p_quantities ? v.sku) then continue; end if;
    if not coalesce((meta->p_provider->'skus') ? v.sku,false)
      or jsonb_typeof(p_quantities->v.sku) <> 'number'
      or (p_quantities->>v.sku) !~ '^[0-9]+$' then raise exception 'Invalid supplier SKU or quantity'; end if;
    units:=(p_quantities->>v.sku)::integer;
    perform 1 from public.inventory_items where variant_id=v.id for update;
    if not found then raise exception 'Inventory missing'; end if;
    -- Open COD orders can be committed locally before being sent to Markaz.
    select coalesce(sum(r.quantity),0) into held from public.inventory_reservations r
      join public.orders o on o.id=r.order_id where r.variant_id=v.id and
      (r.status='reserved' or (r.status='committed' and o.fulfillment_status='unfulfilled'
       and o.status not in ('cancelled','refunded') and
       ((p_provider='markaz' and (o.metadata->'parcels'->'markaz') is null) or
        (p_provider='hhc' and (o.metadata->'hhc'->>'state') is distinct from 'booked'))));
    update public.inventory_items set quantity_available=greatest(units-held,0), supplier_quantity=units
      where variant_id=v.id and (quantity_available<>greatest(units-held,0) or supplier_quantity is distinct from units);
    touched:=touched+1;
    positive:=positive or units>0;
  end loop;
  if touched=0 or touched<>(select count(*) from jsonb_object_keys(p_quantities)) then
    raise exception 'Variant mapping changed';
  end if;
  -- Missing Excel quantities are unknown, not zero. A partial sheet cannot
  -- hide the product unless all variants have explicitly reported zero.
  sold_out:=case when positive then false when touched=total then true
    else coalesce(meta->>'supplier_out'='true',false) end;
  next_meta:=meta - 'supplier_hidden' - 'supplier_out';
  if sold_out then
    next_meta:=next_meta||'{"supplier_out":true}'::jsonb;
    if cfg.auto_hide then next_meta:=next_meta||'{"supplier_hidden":true}'::jsonb; end if;
  end if;
  if next_meta<>meta then update public.products set metadata=next_meta where id=p_id; end if;
  return jsonb_build_object('updated',touched,'hidden',cfg.auto_hide and sold_out);
end $$;
revoke all on function public.apply_supplier_stock(text,uuid,text,jsonb,boolean,uuid) from public, anon, authenticated;
grant execute on function public.apply_supplier_stock(text,uuid,text,jsonb,boolean,uuid) to service_role;
