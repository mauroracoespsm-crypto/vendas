-- contas de cliente (Google ou e-mail): pedidos ficam ligados à conta, além do aparelho
alter table public.orders add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.programs add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.doses add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists orders_user_idx on public.orders (user_id);
create index if not exists programs_user_idx on public.programs (user_id);
create index if not exists doses_user_idx on public.doses (user_id);

-- dados salvos do cliente (nome, telefone, endereço): cada um só vê o seu
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "cliente le o proprio perfil" on public.profiles for select to authenticated using (user_id = (select auth.uid()));
create policy "cliente cria o proprio perfil" on public.profiles for insert to authenticated with check (user_id = (select auth.uid()));
create policy "cliente altera o proprio perfil" on public.profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "admin ve perfis" on public.profiles for select to authenticated using (public.is_admin());

-- pedidos/programadas feitos neste aparelho antes de entrar passam para a conta
create or replace function public.claim_device(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d text := public.dev_hash(p_token); u uuid := auth.uid(); a int; b int; c int;
begin
  if u is null then return jsonb_build_object('error', 'Entre na sua conta.'); end if;
  update public.orders set user_id = u where dev = d and user_id is null; get diagnostics a = row_count;
  update public.programs set user_id = u where dev = d and user_id is null; get diagnostics b = row_count;
  update public.doses set user_id = u where dev = d and user_id is null; get diagnostics c = row_count;
  return jsonb_build_object('orders', a, 'programs', b, 'doses', c);
end $$;

-- dono = mesmo aparelho OU mesma conta
create or replace function public.owns(p_dev text, p_user uuid, p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (p_dev is not null and p_dev = public.dev_hash(p_token)) or (p_user is not null and p_user = auth.uid());
$$;

create or replace function public.my_data(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d text := public.dev_hash(p_token); u uuid := auth.uid();
begin
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(data order by n desc) from (select n, data from public.orders where dev = d or (u is not null and user_id = u) order by n desc limit 80) x), '[]'::jsonb),
    'programs', coalesce((select jsonb_agg(data || jsonb_build_object('id', id)) from public.programs where dev = d or (u is not null and user_id = u)), '[]'::jsonb),
    'doses', coalesce((select jsonb_agg(data || jsonb_build_object('id', id)) from public.doses where dev = d or (u is not null and user_id = u)), '[]'::jsonb),
    'reserved', public.reserved_all());
end $$;

create or replace function public.client_received(p_token text, p_n bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb; nowt text := public.iso_now();
begin
  select data into o from public.orders where n = p_n and public.owns(dev, user_id, p_token) for update;
  if o is null then return jsonb_build_object('error', 'Pedido não encontrado.'); end if;
  if o->>'status' <> 'saiu' then return jsonb_build_object('order', o); end if;
  o := o || jsonb_build_object('status', 'entregue', 'byClient', true);
  o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'entregue', 'at', nowt, 'by', 'cliente'));
  update public.orders set data = o where n = p_n;
  return jsonb_build_object('order', o);
end $$;

create or replace function public.client_prog(p_token text, p_id text, p_action text, p_freq int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.programs where id = p_id and public.owns(dev, user_id, p_token)) then return jsonb_build_object('error', 'Compra programada não encontrada.'); end if;
  return public.prog_change(p_id, p_action, p_freq, 'cliente');
end $$;

revoke all on function public.owns(text, uuid, text) from public, anon, authenticated;
revoke all on function public.claim_device(text) from public, anon;
grant execute on function public.claim_device(text) to authenticated;
grant execute on function public.my_data(text), public.client_received(text, bigint), public.client_prog(text, text, text, int) to anon, authenticated;
