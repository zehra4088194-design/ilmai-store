-- Preserve inventory_admin_only and the existing service-role inventory flows.
drop policy if exists inventory_public_read on public.inventory_items;
