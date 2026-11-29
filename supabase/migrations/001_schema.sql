-- Mauro Vendas: estrutura do banco (versão online)
create extension if not exists pgcrypto with schema extensions;

-- ===== tabelas =====
create table public.admins (email text primary key);

create table public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.secrets (
  id int primary key default 1 check (id = 1),
  ors_key text,
  store_lon double precision,
  store_lat double precision,
  store_addr text
);

create table public.products (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create sequence public.order_n;
create table public.orders (
  n bigint primary key,
  dev text,                         -- hash do aparelho do cliente (nunca o código em si)
  created_at timestamptz not null default now(),
  data jsonb not null
);
create index orders_dev_idx on public.orders (dev);
create index orders_prog_idx on public.orders ((data->>'prog'));

create table public.programs (
  id text primary key,
  dev text,
  data jsonb not null
);
create index programs_dev_idx on public.programs (dev);

create table public.doses (
  id text primary key,
  dev text,
  data jsonb not null
);
create index doses_dev_idx on public.doses (dev);

-- número do pedido: usa a sequência se não vier; guarda n dentro do JSON também
create or replace function public.orders_fill_n() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.n is null then new.n := nextval('public.order_n'); end if;
  new.data := jsonb_set(new.data, '{n}', to_jsonb(new.n));
  return new;
end $$;
create trigger orders_fill_n before insert on public.orders for each row execute function public.orders_fill_n();

-- ===== quem é administrador =====
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admins a
    join auth.users u on lower(u.email) = lower(a.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;

-- ===== segurança por linha =====
alter table public.admins enable row level security;
alter table public.settings enable row level security;
alter table public.secrets enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.programs enable row level security;
alter table public.doses enable row level security;

create policy "configuração é pública" on public.settings for select using (true);
create policy "admin altera configuração" on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "produtos ativos são públicos" on public.products for select using (coalesce((data->>'active')::boolean, true) or public.is_admin());
create policy "admin altera produtos" on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "admin vê pedidos" on public.orders for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin vê programadas" on public.programs for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin vê lembretes" on public.doses for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- admins e secrets: sem política = ninguém lê pela API (só as funções do servidor)

insert into public.settings (id, data) values (1, '{}'::jsonb);
insert into public.secrets (id) values (1);

-- tempo real para o painel
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.products;
alter publication supabase_realtime add table public.programs;
