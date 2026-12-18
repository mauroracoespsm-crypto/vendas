-- Desfaz a migration 016_seguranca.sql (volta ao estado anterior).
drop function if exists public.rate_ok(text, int, int);
drop table if exists public.rate_hits;
drop function if exists public.admin_needs_mfa();
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admins a
    join auth.users u on lower(u.email) = lower(a.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;
