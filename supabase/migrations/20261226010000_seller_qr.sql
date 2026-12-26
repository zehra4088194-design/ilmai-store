alter table public.sellers
  add column qr_expires_at timestamptz,
  add column seller_expires_at timestamptz,
  add column qr_limit integer check (qr_limit between 0 and 1000000),
  add column qr_used integer not null default 0 check (qr_used >= 0),
  add column qr_total bigint not null default 0,
  add column qr_cycle uuid not null default gen_random_uuid();

create table public.seller_qr_events (
  seller_id uuid not null references public.sellers(id) on delete cascade,
  request_id uuid not null,
  cycle uuid not null,
  provider text not null check(provider in ('bank','jazzcash','easypaisa')),
  kind text not null check(kind in ('raast','details','jazzcash')),
  amount bigint not null check(amount between 1 and 9999999999),
  last_four text not null check(last_four ~ '^[A-Z0-9]{4}$'),
  fingerprint text not null,
  created_at timestamptz not null default now(),
  primary key(seller_id,request_id)
);
create index seller_qr_recent on public.seller_qr_events (seller_id,created_at desc);
alter table public.seller_qr_events enable row level security;
revoke all on public.seller_qr_events from public,anon,authenticated;
grant select,insert on public.seller_qr_events to service_role;

create function public.issue_seller_qr(p_seller uuid,p_request uuid,p_provider text,p_kind text,
  p_amount bigint,p_suffix text,p_fingerprint text) returns text
language plpgsql security invoker set search_path='' as $$
declare s public.sellers%rowtype; prior public.seller_qr_events%rowtype;
begin
  select * into s from public.sellers where id=p_seller for update;
  if not found or s.status <> 'active' then return 'inactive'; end if;
  if s.qr_expires_at <= clock_timestamp() or s.seller_expires_at <= clock_timestamp() then return 'expired'; end if;
  select * into prior from public.seller_qr_events where seller_id=p_seller and request_id=p_request;
  if found then
    if prior.fingerprint=p_fingerprint and prior.cycle=s.qr_cycle then return 'ok'; end if;
    return 'conflict';
  end if;
  if s.qr_used >= s.qr_limit then return 'limit'; end if;
  insert into public.seller_qr_events(seller_id,request_id,cycle,provider,kind,amount,last_four,fingerprint)
    values(p_seller,p_request,s.qr_cycle,p_provider,p_kind,p_amount,p_suffix,p_fingerprint);
  update public.sellers set qr_used=qr_used+1,qr_total=qr_total+1 where id=p_seller;
  return 'ok';
end;
$$;
revoke all on function public.issue_seller_qr(uuid,uuid,text,text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.issue_seller_qr(uuid,uuid,text,text,bigint,text,text) to service_role;
