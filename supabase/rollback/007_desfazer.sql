-- Desfaz a migration 007_seguranca.sql (volta ao estado da 006).
drop trigger if exists audit_products on public.products;
drop trigger if exists audit_settings on public.settings;
drop trigger if exists audit_admins on public.admins;
drop trigger if exists audit_orders on public.orders;
drop trigger if exists audit_programs on public.programs;
drop function if exists public.audit_row();
drop table if exists public.audit_log;
drop function if exists public.rate_ok(text, int, int);
drop table if exists public.rate_hits;
drop function if exists public.admin_needs_mfa();
alter table public.profiles drop constraint if exists profiles_data_size;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admins a
    join auth.users u on lower(u.email) = lower(a.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;
