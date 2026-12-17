-- 016: pedidos do iFood que a loja entrega aparecem na aba Entregas (cartão "Chegou do iFood").
-- A função `ifood` (online/ifood/index.ts) busca os pedidos no iFood a cada 30 s e grava aqui.
-- Quem lê: os mesmos e-mails da nuvem do PDV/Entregas (pdv_ok). Só a função (service role) grava pedidos novos.
-- AINDA NÃO APLICADA. Desfazer: supabase/rollback/016_desfazer.sql
create table if not exists public.ifood_pedidos (
  id text primary key,                 -- id do pedido no iFood (uuid)
  numero text not null default '',     -- displayId, o número curto que aparece no Gestor de Pedidos
  criado_em timestamptz not null default now(),
  cliente text not null default '',
  localizador text not null default '',-- 8 números do telefone do iFood (o "ID do pedido iFood" da tela de Entregas)
  endereco text not null default '',
  complemento text not null default '',
  referencia text not null default '',
  lat double precision,
  lng double precision,
  pago boolean not null default true,
  total_cents integer not null default 0,
  troco_cents integer,
  status text not null default 'novo' check (status in ('novo','usado','ignorado','cancelado'))
);
alter table public.ifood_pedidos enable row level security;
create policy "ifood lê" on public.ifood_pedidos for select to authenticated using (public.pdv_ok());
create policy "ifood marca" on public.ifood_pedidos for update to authenticated using (public.pdv_ok()) with check (public.pdv_ok());
revoke insert, delete on public.ifood_pedidos from anon, authenticated;
-- a equipe só pode mudar o status (usado/ignorado)
revoke update on public.ifood_pedidos from anon, authenticated;
grant update (status) on public.ifood_pedidos to authenticated;

-- token do iFood (dura 3 h) e chave do agendador; só o servidor lê
create table if not exists public.ifood_estado (
  id int primary key default 1 check (id = 1),
  token text, token_expira timestamptz,
  cron_key text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  ultimo_ok timestamptz, ultimo_erro text
);
insert into public.ifood_estado (id) values (1) on conflict do nothing;
alter table public.ifood_estado enable row level security;
revoke all on public.ifood_estado from anon, authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- a cada 30 s chama a função; também apaga pedidos com mais de 7 dias (dados pessoais do cliente)
select cron.schedule('ifood-buscar', '30 seconds', $$
  select net.http_post(
    url := 'https://enjzzwhjvgxiihmteuyu.supabase.co/functions/v1/ifood',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-key',(select cron_key from public.ifood_estado where id = 1)),
    body := '{}'::jsonb, timeout_milliseconds := 25000);
$$);
select cron.schedule('ifood-limpar', '17 4 * * *', $$ delete from public.ifood_pedidos where criado_em < now() - interval '7 days' $$);
