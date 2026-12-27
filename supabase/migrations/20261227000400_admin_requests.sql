-- Reflect decisions from every admin screen without maintaining a second queue.
create view public.admin_requests with (security_invoker=true) as
select 'order' as kind, o.id, o.created_at, o.order_number as title,
  concat_ws(' · ',o.customer_email,o.currency || ' ' || (o.total_minor/100.0)::numeric(14,2),
    (select string_agg(i.product_name_snapshot || ' × ' || i.quantity, ', ') from public.order_items i where i.order_id=o.id)) as detail,
  coalesce(o.metadata->'hhc'->>'state',o.status) as state,
  case when o.status='cancelled' then 'declined'
       when o.status='pending' and o.payment_status='pending' then 'pending' else 'accepted' end as bucket
from public.orders o where o.metadata->>'payment_method'='cod'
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
