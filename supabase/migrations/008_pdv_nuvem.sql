-- 008: nuvem do PDV (balcão). Guarda os dados do PDV para todos os aparelhos ficarem iguais.
-- Não toca nas tabelas da loja online. Cada registro do PDV (produto, venda, caixa...) vira uma linha.
-- kind: p=produto, s=venda, m=movimentação, c=caixa, f=conta, pl=plano de contas, cat=categoria,
--       cfg=configurações (linha única), cont=contagem de estoque (linha única)

create table if not exists public.pdv_membros (
  email text primary key check (email = lower(email)),
  criado timestamptz not null default now()
);
alter table public.pdv_membros enable row level security;
-- sem política: ninguém lê nem altera pela API; só pelo painel do Supabase / SQL.

insert into public.pdv_membros (email) select lower(email) from public.admins on conflict do nothing;

create sequence if not exists public.pdv_rev;

create table if not exists public.pdv_rec (
  kind text not null check (kind in ('p','s','m','c','f','pl','cat','cfg','cont')),
  id text not null check (length(id) between 1 and 64),
  data jsonb not null,
  deleted boolean not null default false,
  rev bigint not null default nextval('public.pdv_rev'),
  device text,
  updated_at timestamptz not null default now(),
  primary key (kind, id),
  constraint pdv_rec_tamanho check (pg_column_size(data) < 200000)
);
create index if not exists pdv_rec_rev on public.pdv_rec (rev);

create or replace function public.pdv_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pdv_membros m
    join auth.users u on lower(u.email) = m.email
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.pdv_ok() from public, anon;
grant execute on function public.pdv_ok() to authenticated;

-- toda gravação ganha um número novo (rev): é assim que os aparelhos sabem o que mudou
create or replace function public.pdv_rec_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.rev := nextval('public.pdv_rev');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists pdv_rec_touch on public.pdv_rec;
create trigger pdv_rec_touch before insert or update on public.pdv_rec
  for each row execute function public.pdv_rec_touch();

alter table public.pdv_rec enable row level security;
drop policy if exists "pdv lê" on public.pdv_rec;
drop policy if exists "pdv grava" on public.pdv_rec;
drop policy if exists "pdv altera" on public.pdv_rec;
create policy "pdv lê" on public.pdv_rec for select to authenticated using (public.pdv_ok());
create policy "pdv grava" on public.pdv_rec for insert to authenticated with check (public.pdv_ok());
create policy "pdv altera" on public.pdv_rec for update to authenticated using (public.pdv_ok()) with check (public.pdv_ok());
-- sem DELETE: apagar = marcar deleted=true (assim os outros aparelhos ficam sabendo)

revoke all on public.pdv_rec from anon;
revoke all on public.pdv_membros from anon, authenticated;
grant select, insert, update on public.pdv_rec to authenticated;
grant usage on sequence public.pdv_rev to authenticated;
