alter table public.sellers
  drop constraint sellers_status_check,
  add constraint sellers_status_check check (status in ('pending','active','rejected','suspended')),
  alter column status set default 'pending';

-- Also cover requests made by older application instances during rollout.
create function public.start_seller_review() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.status := 'pending';
  return new;
end;
$$;
revoke execute on function public.start_seller_review() from public, anon, authenticated;
create trigger start_seller_review before insert on public.sellers
for each row execute function public.start_seller_review();
