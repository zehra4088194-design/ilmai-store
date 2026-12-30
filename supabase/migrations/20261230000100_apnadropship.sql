-- Keep existing settings and avoid breaking older servers that require exactly three rows.
alter table public.supplier_stock_settings drop constraint supplier_stock_settings_provider_check;
alter table public.supplier_stock_settings add constraint supplier_stock_settings_provider_check
  check (provider in ('hhc','markaz','gelato','apna'));

-- Register once, on first use by the upgraded server. Never overwrite an admin's settings.
create or replace function public.ensure_apna_stock() returns void
language sql security definer set search_path = '' as $$
  insert into public.supplier_stock_settings(provider,auto_sync,auto_hide)
    values ('apna',true,true) on conflict (provider) do nothing;
$$;
revoke all on function public.ensure_apna_stock() from public, anon, authenticated;
grant execute on function public.ensure_apna_stock() to service_role;

-- Retain the reservation deduction until an ApnaDropship booking is acknowledged.
create or replace function public.apply_supplier_stock(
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
        (p_provider in ('hhc','apna') and (o.metadata->p_provider->>'state') is distinct from 'booked'))));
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

-- Reflect decisions from every admin screen without maintaining a second queue.
create or replace view public.admin_requests with (security_invoker=true) as
select 'order' as kind, o.id, o.created_at, o.order_number as title,
  concat_ws(' · ',o.customer_email,o.currency || ' ' || (o.total_minor/100.0)::numeric(14,2),
    (select string_agg(i.product_name_snapshot || ' × ' || i.quantity, ', ') from public.order_items i where i.order_id=o.id)) as detail,
  coalesce('apna_' || (o.metadata->'apna'->>'state'),o.metadata->'hhc'->>'state',o.status) as state,
  case when o.status='cancelled' then 'declined'
       when o.status='pending' and o.payment_status='pending' then 'pending' else 'accepted' end as bucket
from public.orders o where o.metadata->>'payment_method'='cod'
  and coalesce(o.metadata->'apna'->>'state','') <> 'preparing'
  and coalesce(o.metadata->'hhc'->>'state','') <> 'preparing'
union all
select 'seller',id,created_at,coalesce(business_name,email,'Seller'),email,status,
  case status when 'pending' then 'pending' when 'active' then 'accepted' else 'declined' end
from public.sellers
union all
select 'product',p.id,p.created_at,p.title,concat_ws(' · ',s.business_name,s.email),p.status,
  case p.status when 'draft' then 'pending' when 'published' then 'accepted' else 'declined' end
from public.products p join public.sellers s on s.id=p.seller_id
union all
select 'return',r.id,r.created_at,o.order_number,r.reason,r.status,
  case r.status when 'requested' then 'pending' when 'rejected' then 'declined' else 'accepted' end
from public.order_return_requests r join public.orders o on o.id=r.order_id
union all
select 'review',r.id,r.created_at,p.title,concat_ws(' · ',r.rating || '/5',r.title,r.body),r.moderation_status,
  case r.moderation_status when 'pending' then 'pending' when 'approved' then 'accepted' else 'declined' end
from public.reviews r join public.products p on p.id=r.product_id
union all
select 'notes',id,created_at,request_number || ' · ' || subject,concat_ws(' · ',student_name,university,program,chapters_topics,additional_details),status,
  case status when 'pending' then 'pending' when 'cancelled' then 'declined' else 'accepted' end
from public.university_note_requests
union all
select 'payment',o.id,c.created_at,o.order_number,concat_ws(' · ',o.customer_email,c.transaction_reference,c.customer_note),c.status,
  case when o.status='cancelled' or c.status='rejected' then 'declined'
       when o.payment_status='paid' or c.status='approved' then 'accepted' else 'pending' end
from public.manual_payment_claims c join public.orders o on o.id=c.order_id
where c.status <> 'awaiting_proof';
revoke all on public.admin_requests from public, anon, authenticated;
grant select on public.admin_requests to service_role;
