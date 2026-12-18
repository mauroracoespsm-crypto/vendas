-- 018: Pix automático também no PDV (balcão). Depende da 017 (credenciais do Itaú no Vault, pix_api).
-- O PDV pede uma cobrança com o valor da venda (QR code dinâmico) e pergunta a cada poucos segundos se caiu.
-- Só quem é da equipe do PDV (pdv_membros, login da Nuvem) pode criar e conferir. As cobranças do PDV
-- não têm pedido: ficam em pix_pdv_cobs. O txid começa com "MP" (as da loja começam com "MR").
-- Como na loja, nunca confia num aviso: pergunta ao Itaú (GET /cob/{txid}) e confere o valor.

create table if not exists public.pix_pdv_cobs (
  txid text primary key,
  ref text not null,                       -- código da tentativa no PDV (reusa a cobrança se reabrir a tela)
  valor numeric(10,2) not null,
  emv text not null,
  status text not null default 'ativa',    -- ativa | paga | expirada
  quem uuid not null,                      -- conta da Nuvem que gerou
  criado timestamptz not null default now(),
  expira timestamptz not null,
  checado timestamptz,
  pago_em timestamptz,
  e2e text,
  recebido numeric(10,2)
);
create index if not exists pix_pdv_cobs_ref_idx on public.pix_pdv_cobs (ref);
create index if not exists pix_pdv_cobs_criado_idx on public.pix_pdv_cobs (criado);
alter table public.pix_pdv_cobs enable row level security;
revoke all on public.pix_pdv_cobs from public, anon, authenticated;

-- a conta é da equipe do PDV? (mesma regra de pdv_ok, mas pelo id, porque quem chama é a função com service_role)
create or replace function public.pdv_membro(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_uid is not null and exists (
    select 1 from public.pdv_membros m join auth.users u on lower(u.email) = m.email
    where u.id = p_uid and u.email_confirmed_at is not null);
$$;

-- ligado no PDV = Pix automático ligado no painel e chave guardada
create or replace function public.pix_pdv_status(p_uid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.pdv_membro(p_uid) then return jsonb_build_object('error', 'sem_acesso'); end if;
  return jsonb_build_object('ligado', coalesce((select data->>'pixAuto' from public.settings where id = 1), 'false') = 'true'
    and public.pix_cfg('chave') is not null);
end $$;

create or replace function public.pix_pdv_criar(p_uid uuid, p_valor numeric, p_ref text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c record; tx text; r jsonb; emv text; v numeric := round(p_valor, 2); chave text := public.pix_cfg('chave');
begin
  if not public.pdv_membro(p_uid) then return jsonb_build_object('error', 'sem_acesso'); end if;
  if coalesce((select data->>'pixAuto' from public.settings where id = 1), 'false') <> 'true' or chave is null then
    return jsonb_build_object('error', 'desligado');
  end if;
  if v is null or v < 0.01 or v > 50000 then return jsonb_build_object('error', 'valor'); end if;
  if coalesce(p_ref, '') !~ '^[A-Za-z0-9_-]{6,40}$' then return jsonb_build_object('error', 'ref'); end if;
  select * into c from public.pix_pdv_cobs where ref = p_ref and valor = v and status in ('ativa', 'paga') and expira > now() + interval '1 minute' order by criado desc limit 1;
  if found then return jsonb_build_object('txid', c.txid, 'emv', c.emv, 'valor', c.valor, 'expira', c.expira, 'paid', c.status = 'paga'); end if;
  if (select count(*) from public.pix_pdv_cobs where quem = p_uid and criado > now() - interval '1 hour') >= 120 then
    return jsonb_build_object('error', 'muitas');
  end if;
  tx := 'MP' || substr(md5(extensions.gen_random_uuid()::text), 1, 30);
  r := public.pix_api('PUT', '/cob/' || tx, jsonb_build_object(
    'calendario', jsonb_build_object('expiracao', 900),
    'valor', jsonb_build_object('original', to_char(v, 'FM9999990.00')),
    'chave', chave,
    'solicitacaoPagador', 'Compra no balcão - Mauro Rações'));
  emv := coalesce(r->'body'->>'pixCopiaECola', r->'body'->>'emv');
  if coalesce((r->>'http')::int, 0) not between 200 and 299 or emv is null then
    update public.pix_estado set ultimo_erro = left('cob pdv: ' || coalesce(r->>'erro', (r->>'http') || ' ' || (r->>'body')), 300) where id = 1;
    return jsonb_build_object('error', 'itau');
  end if;
  insert into public.pix_pdv_cobs (txid, ref, valor, emv, quem, expira) values (tx, p_ref, v, emv, p_uid, now() + interval '900 seconds');
  delete from public.pix_pdv_cobs where criado < now() - interval '90 days';
  return jsonb_build_object('txid', tx, 'emv', emv, 'valor', v, 'expira', now() + interval '900 seconds');
end $$;

-- pergunta ao Itaú (usado pelo PDV e pelo aviso do Itaú). Devolve {status, paid, valor, e2e}.
create or replace function public.pix_pdv_check(p_txid text, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c record; r jsonb; st text; soma numeric; v_e2e text;
begin
  select * into c from public.pix_pdv_cobs where txid = p_txid for update;
  if not found then return jsonb_build_object('status', 'nao_existe'); end if;
  if c.status <> 'ativa' then return jsonb_build_object('status', c.status, 'paid', c.status = 'paga', 'valor', c.recebido, 'e2e', c.e2e); end if;
  if not p_force and c.checado > now() - interval '2 seconds' then return jsonb_build_object('status', 'ativa', 'paid', false); end if;
  update public.pix_pdv_cobs set checado = now() where txid = p_txid;
  r := public.pix_api('GET', '/cob/' || p_txid, null);
  if coalesce((r->>'http')::int, 0) <> 200 then return jsonb_build_object('status', 'ativa', 'paid', false, 'falha', true); end if;
  st := r->'body'->>'status';
  if st = 'CONCLUIDA' then
    select coalesce(sum((x->>'valor')::numeric), 0), min(x->>'endToEndId') into soma, v_e2e from jsonb_array_elements(coalesce(r->'body'->'pix', '[]'::jsonb)) x;
    if soma + 0.001 < c.valor then return jsonb_build_object('status', 'ativa', 'paid', false); end if;
    update public.pix_pdv_cobs set status = 'paga', pago_em = now(), e2e = v_e2e, recebido = soma where txid = p_txid;
    return jsonb_build_object('status', 'paga', 'paid', true, 'valor', soma, 'e2e', v_e2e);
  elsif st like 'REMOVIDA%' or c.expira < now() - interval '5 minutes' then
    update public.pix_pdv_cobs set status = 'expirada' where txid = p_txid;
    return jsonb_build_object('status', 'expirada', 'paid', false);
  end if;
  return jsonb_build_object('status', 'ativa', 'paid', false);
end $$;

create or replace function public.pix_pdv_conferir(p_uid uuid, p_txid text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pdv_membro(p_uid) then return jsonb_build_object('error', 'sem_acesso'); end if;
  return public.pix_pdv_check(p_txid, false);
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.pdv_membro(uuid)', 'public.pix_pdv_status(uuid)', 'public.pix_pdv_criar(uuid, numeric, text)',
    'public.pix_pdv_check(text, boolean)', 'public.pix_pdv_conferir(uuid, text)'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
    execute 'grant execute on function ' || f || ' to service_role';
  end loop;
end $$;
