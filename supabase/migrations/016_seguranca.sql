-- 016: fecha as 2 brechas achadas no teste de segurança de 17/12/2026
--  1) limite de uso da função "pedido" (pedidos falsos em massa seguravam o estoque e gastavam a cota do frete)
--  2) código de 6 números do celular (verificação em duas etapas) para o administrador
-- Para desfazer: supabase/rollback/016_desfazer.sql

-- ===== 1) limite de uso =====
create table if not exists public.rate_hits (
  k text not null,                      -- resumo (hash) do IP ou do aparelho; nunca o IP em si
  at timestamptz not null default now()
);
create index if not exists rate_hits_k_at on public.rate_hits (k, at);
create index if not exists rate_hits_at on public.rate_hits (at);
alter table public.rate_hits enable row level security;   -- sem política: ninguém lê nem grava pela API

-- true = pode; false = passou do limite (p_max usos em p_secs segundos)
create or replace function public.rate_ok(p_key text, p_max int, p_secs int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare c int;
begin
  if random() < 0.05 then delete from public.rate_hits where at < now() - interval '1 day'; end if;
  select count(*) into c from public.rate_hits where k = left(p_key, 64) and at > now() - make_interval(secs => p_secs);
  if c >= p_max then return false; end if;
  insert into public.rate_hits (k) values (left(p_key, 64));
  return true;
end $$;
revoke all on function public.rate_ok(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_ok(text, int, int) to service_role;

-- ===== 2) verificação em duas etapas =====
-- Admin SEM o código ativado: entra só com a senha (como hoje).
-- Admin COM o código ativado: o painel (e as funções de dono no app) só liberam depois do código (nível aal2).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admins a
    join auth.users u on lower(u.email) = lower(a.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and (coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
           or not exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'))
  );
$$;

-- o painel pergunta se a conta logada é de admin com código ativado e ainda sem o código nesta sessão
create or replace function public.admin_needs_mfa() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admins a
    join auth.users u on lower(u.email) = lower(a.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and coalesce(auth.jwt()->>'aal', 'aal1') <> 'aal2'
      and exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified')
  );
$$;
revoke all on function public.admin_needs_mfa() from public, anon;
grant execute on function public.admin_needs_mfa() to authenticated;
