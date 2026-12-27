-- App mutations use server-admin. The auth.users profile trigger runs as SECURITY DEFINER.
revoke insert, update, delete on table public.reviews, public.order_return_requests,
  public.profiles from anon, authenticated, public;
grant insert, update, delete on table public.reviews, public.order_return_requests,
  public.profiles to service_role;
