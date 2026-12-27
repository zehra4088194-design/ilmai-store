-- Only a successful unique insert permits a handoff. No bearer tokens or emails stored.
create table public.study_handoff_receipts (
  jti uuid primary key,
  expires_at timestamptz not null
);
alter table public.study_handoff_receipts enable row level security;
revoke all on public.study_handoff_receipts from public, anon, authenticated;
grant insert, select, delete on public.study_handoff_receipts to service_role;
create index study_handoff_expiry on public.study_handoff_receipts(expires_at);
