-- 007: reforço de segurança
--  1) limite de tentativas (rate limit) para a função "pedido"
--  2) registro de alterações (auditoria) no painel
--  3) verificação em duas etapas (MFA) passa a valer para o painel quando o admin ativar
--  4) limite de tamanho no perfil do cliente
-- Para desfazer: supabase/rollback/007_desfazer.sql

-- ===== 1) limite de tentativas =====
create table if not exists public.rate_hits (
  k text not null,                      -- resumo (hash) do IP ou do aparelho; nunca o IP em si
  at timestamptz not null default now()
);
create index if not exists rate_hits_k_at on public.rate_hits (k, at);
create index if not exists rate_hits_at on public.rate_hits (at);
alter table public.rate_hits enable row level security;   -- sem política: ninguém lê pela API

create or replace function public.rate_ok(p_key text, p_max int, p_secs int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare c int;
begin
  if random() < 0.05 then delete from public.rate_hits where at < now() - interval '1 day'; end if;
  select count(*) into c from public.rate_hits where k = p_key and at > now() - make_interval(secs => p_secs);
  if c >= p_max then return false; end if;
  insert into public.rate_hits (k) values (left(p_key, 64));
  return true;
end $$;
revoke all on function public.rate_ok(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_ok(text, int, int) to service_role;

-- ===== 2) registro de alterações =====
create table if not exists public.audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  who text,            -- e-mail de quem fez (ou 'sistema')
  tbl text not null,   -- tabela
  op text not null,    -- INSERT / UPDATE / DELETE
  ref text,            -- id do produto / número do pedido
  antes jsonb,         -- como estava (permite desfazer um erro)
  depois jsonb
);
create index if not exists audit_log_at on public.audit_log (at desc);
alter table public.audit_log enable row level security;
drop policy if exists "admin le o registro" on public.audit_log;
create policy "admin le o registro" on public.audit_log for select to authenticated using (public.is_admin());
-- ninguém altera nem apaga o registro pela API (sem política de insert/update/delete)

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  quem text := coalesce(auth.jwt()->>'email', 'sistema');
begin
  -- pedidos: só registra mudanças feitas por pessoas (o servidor da loja cria/liga pedidos o tempo todo)
  if tg_table_name = 'orders' then
    if quem = 'sistema' then return null; end if;
    o := case when o is not null then jsonb_build_object('status', o->'data'->>'status', 'paySt', o->'data'->>'paySt') end;
    n := case when n is not null then jsonb_build_object('status', n->'data'->>'status', 'paySt', n->'data'->>'paySt') end;
  end if;
  insert into public.audit_log (who, tbl, op, ref, antes, depois)
  values (quem, tg_table_name, tg_op, coalesce(r->>'id', r->>'n', r->>'email'), o, n);
  if random() < 0.01 then delete from public.audit_log where at < now() - interval '1 year'; end if;
  return null;
end $$;
revoke all on function public.audit_row() from public, anon, authenticated;

drop trigger if exists audit_products on public.products;
create trigger audit_products after insert or update or delete on public.products for each row execute function public.audit_row();
drop trigger if exists audit_settings on public.settings;
create trigger audit_settings after update on public.settings for each row execute function public.audit_row();
drop trigger if exists audit_admins on public.admins;
create trigger audit_admins after insert or update or delete on public.admins for each row execute function public.audit_row();
drop trigger if exists audit_orders on public.orders;
create trigger audit_orders after update or delete on public.orders for each row execute function public.audit_row();
drop trigger if exists audit_programs on public.programs;
create trigger audit_programs after delete on public.programs for each row execute function public.audit_row();

-- ===== 3) verificação em duas etapas =====
-- Admin SEM verificação ativada: entra só com a senha (como hoje).
-- Admin COM verificação ativada: o painel só libera depois do código do aplicativo (nível aal2).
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

-- o painel pergunta se o e-mail logado é de admin (mesmo antes do código), para saber se pede o código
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

-- ===== 4) tamanho do perfil do cliente =====
alter table public.profiles drop constraint if exists profiles_data_size;
alter table public.profiles add constraint profiles_data_size check (pg_column_size(data) < 8000) not valid;
