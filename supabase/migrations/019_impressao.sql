-- 019: fila de impressão da notinha do PDV.
-- O tablet/celular manda a notinha pronta (HTML do cupom) para esta fila; o computador da loja, com o app aberto
-- no modo "computador da impressora", pega o que chegou e imprime na impressora ligada a ele.
-- Só quem é da equipe do PDV (pdv_membros, login da Nuvem) lê e grava. Não toca em nenhuma outra tabela.
-- Notinhas com mais de 7 dias são apagadas sozinhas (a cada vez que o computador pega a fila).

create table if not exists public.pdv_impressao (
  id bigint generated always as identity primary key,
  html text not null check (length(html) between 1 and 60000),
  titulo text check (length(titulo) <= 120),
  origem text check (length(origem) <= 60),
  criado timestamptz not null default now(),
  impresso_em timestamptz,
  impresso_por text check (length(impresso_por) <= 60)
);
create index if not exists pdv_impressao_fila on public.pdv_impressao (id) where impresso_em is null;
create index if not exists pdv_impressao_criado on public.pdv_impressao (criado);

alter table public.pdv_impressao enable row level security;
drop policy if exists "impressao lê" on public.pdv_impressao;
drop policy if exists "impressao manda" on public.pdv_impressao;
create policy "impressao lê" on public.pdv_impressao for select to authenticated using (public.pdv_ok());
create policy "impressao manda" on public.pdv_impressao for insert to authenticated
  with check (public.pdv_ok() and impresso_em is null and impresso_por is null);
-- sem UPDATE/DELETE direto: quem marca "impresso" é a função abaixo

revoke all on public.pdv_impressao from public, anon, authenticated;
grant select on public.pdv_impressao to authenticated;
grant insert (html, titulo, origem) on public.pdv_impressao to authenticated;

-- o computador da impressora pega as notinhas que chegaram (até 5 por vez) e já marca como impressas.
-- "skip locked": se houver dois computadores ligados, cada notinha sai em um só.
-- Notinha esquecida há mais de 30 min não sai sozinha (o cliente já foi): fica na lista para imprimir à mão.
create or replace function public.pdv_impressao_pegar(p_estacao text) returns setof public.pdv_impressao
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pdv_ok() then raise exception 'sem acesso' using errcode = '42501'; end if;
  delete from public.pdv_impressao where criado < now() - interval '7 days';
  return query
  update public.pdv_impressao t set impresso_em = now(), impresso_por = left(coalesce(p_estacao, 'computador'), 60)
  where t.id in (select f.id from public.pdv_impressao f
                 where f.impresso_em is null and f.criado > now() - interval '30 minutes'
                 order by f.id limit 5 for update skip locked)
  returning t.*;
end $$;
revoke all on function public.pdv_impressao_pegar(text) from public, anon;
grant execute on function public.pdv_impressao_pegar(text) to authenticated;
