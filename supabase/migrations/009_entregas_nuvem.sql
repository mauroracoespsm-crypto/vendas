-- 009: nuvem das Entregas no mesmo banco da loja e do PDV.
-- Antes ficava num projeto Supabase separado, que pausava sozinho no plano grátis.
-- Uma linha só (id = 1) com todos os dados das Entregas, como o sistema já fazia.
-- Quem pode usar: os mesmos e-mails da nuvem do PDV (tabela pdv_membros, função pdv_ok).
-- Não toca nas tabelas da loja online nem do PDV.

create table if not exists public.entregas_dados (
  id smallint primary key default 1 check (id = 1),
  data jsonb not null,
  rev bigint not null,
  device text,
  updated_at timestamptz not null default now(),
  constraint entregas_dados_tamanho check (pg_column_size(data) < 20000000)
);

alter table public.entregas_dados enable row level security;
drop policy if exists "entregas lê" on public.entregas_dados;
drop policy if exists "entregas grava" on public.entregas_dados;
drop policy if exists "entregas altera" on public.entregas_dados;
create policy "entregas lê" on public.entregas_dados for select to authenticated using (public.pdv_ok());
create policy "entregas grava" on public.entregas_dados for insert to authenticated with check (public.pdv_ok());
create policy "entregas altera" on public.entregas_dados for update to authenticated using (public.pdv_ok()) with check (public.pdv_ok());
-- sem DELETE pela API

revoke all on public.entregas_dados from anon;
grant select, insert, update on public.entregas_dados to authenticated;
